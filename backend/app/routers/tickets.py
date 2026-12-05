"""HR ticket escalation & HR Escalation Inbox endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.audit import record_audit
from app.auth import get_current_user, require_roles
from app.database import get_db
from app.models import Conversation, Message, Ticket, User
from app.schemas import EscalateRequest, InboxTicketOut, TicketOut, TicketReplyRequest

router = APIRouter(prefix="/api/tickets", tags=["tickets"])


@router.get("/my", response_model=list[TicketOut])
def list_my_tickets(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[TicketOut]:
    """List escalated HR tickets submitted by the current user."""
    rows = (
        db.query(Ticket)
        .filter(Ticket.user_id == current_user.id)
        .order_by(Ticket.created_at.desc())
        .all()
    )
    return [TicketOut.model_validate(t) for t in rows]


@router.post("/escalate", response_model=TicketOut)
def escalate_message_to_hr(
    payload: EscalateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TicketOut:
    """Create an HR escalation ticket from any assistant answer."""
    msg = db.get(Message, payload.message_id)
    if msg is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found")
    conv = db.get(Conversation, msg.conversation_id)
    if conv is None or conv.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    prev_user_msg = (
        db.query(Message)
        .filter(
            Message.conversation_id == conv.id,
            Message.sender == "user",
            Message.id < msg.id,
        )
        .order_by(Message.id.desc())
        .first()
    )
    question_text = prev_user_msg.content if prev_user_msg else msg.content[:200]
    if payload.note:
        question_text = f"{question_text}\n\nEmployee note: {payload.note}"

    ticket = Ticket(
        user_id=current_user.id,
        source_message_id=msg.id,
        subject=(payload.subject or question_text)[:120],
        question=question_text,
        status="open",
        evidence_json=msg.citations_json or [],
        trace_json=msg.trace_json or {},
    )
    db.add(ticket)
    db.flush()
    record_audit(
        db,
        actor_user_id=current_user.id,
        action="ticket_escalated",
        target_type="ticket",
        target_id=ticket.id,
        details={"source_message_id": msg.id, "manual": True},
    )
    db.commit()
    db.refresh(ticket)
    return TicketOut.model_validate(ticket)


@router.get("/inbox", response_model=list[InboxTicketOut])
def list_hr_inbox(
    status_filter: str | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("hr", "admin")),
) -> list[InboxTicketOut]:
    """List escalated tickets for HR/Admin review with requester context."""
    q = db.query(Ticket)
    if status_filter:
        q = q.filter(Ticket.status == status_filter)
    tickets = q.order_by(Ticket.created_at.desc()).all()

    users_by_id = {u.id: u for u in db.query(User).all()}
    result: list[InboxTicketOut] = []
    for t in tickets:
        req_user = users_by_id.get(t.user_id)
        base = TicketOut.model_validate(t).model_dump()
        result.append(
            InboxTicketOut(
                **base,
                requester_name=req_user.full_name if req_user else "Employee",
                requester_role=req_user.role if req_user else "employee",
                requester_employment_type=req_user.employment_type if req_user else "",
                requester_location=req_user.location if req_user else "",
            )
        )
    return result


@router.post("/{ticket_id}/reply", response_model=TicketOut)
def reply_to_ticket(
    ticket_id: int,
    payload: TicketReplyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("hr", "admin")),
) -> TicketOut:
    """Save HR response to an escalated ticket and optionally flag as policy gap."""
    ticket = db.get(Ticket, ticket_id)
    if ticket is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found")

    ticket.hr_reply = payload.reply.strip()
    ticket.replied_by = current_user.id
    ticket.status = "answered"
    if payload.flag_policy_gap:
        ticket.flagged_policy_gap = True

    record_audit(
        db,
        actor_user_id=current_user.id,
        action="ticket_replied",
        target_type="ticket",
        target_id=ticket.id,
        details={"flagged_policy_gap": ticket.flagged_policy_gap},
    )
    db.commit()
    db.refresh(ticket)
    return TicketOut.model_validate(ticket)


@router.post("/{ticket_id}/flag-gap", response_model=TicketOut)
def toggle_policy_gap_flag(
    ticket_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("hr", "admin")),
) -> TicketOut:
    """Flag or unflag an escalated ticket as a policy gap / FAQ candidate."""
    ticket = db.get(Ticket, ticket_id)
    if ticket is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found")

    ticket.flagged_policy_gap = not ticket.flagged_policy_gap
    if ticket.flagged_policy_gap and ticket.status == "open":
        ticket.status = "flagged_gap"

    record_audit(
        db,
        actor_user_id=current_user.id,
        action="ticket_flag_gap",
        target_type="ticket",
        target_id=ticket.id,
        details={"flagged_policy_gap": ticket.flagged_policy_gap},
    )
    db.commit()
    db.refresh(ticket)
    return TicketOut.model_validate(ticket)
