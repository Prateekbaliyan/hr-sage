"""HR Action Autopilot endpoints: draft, edit, confirm (with mock HRIS), and cancel."""

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.audit import record_audit
from app.auth import get_current_user
from app.database import get_db
from app.models import ActionRequest, User
from app.schemas import ActionDraftCreate, ActionDraftUpdate, ActionRequestOut
from app.tools.hr_actions import get_hris_provider

router = APIRouter(prefix="/api/actions", tags=["actions"])


def _get_owned_action(db: Session, action_id: int, user: User) -> ActionRequest:
    req = db.get(ActionRequest, action_id)
    if req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Action request not found")
    if req.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    return req


@router.get("/my", response_model=list[ActionRequestOut])
def list_my_actions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ActionRequestOut]:
    """List action drafts and submitted HR actions belonging to the current user."""
    rows = (
        db.query(ActionRequest)
        .filter(ActionRequest.user_id == current_user.id)
        .order_by(ActionRequest.created_at.desc())
        .all()
    )
    return [ActionRequestOut.model_validate(r) for r in rows]


@router.post("/draft", response_model=ActionRequestOut)
def create_action_draft(
    payload: ActionDraftCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ActionRequestOut:
    """Create a new HR action draft requiring explicit user confirmation before submission."""
    if payload.action_type not in {"leave_request", "hr_ticket", "onboarding_checklist"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported action type")

    draft = ActionRequest(
        user_id=current_user.id,
        conversation_id=payload.conversation_id,
        action_type=payload.action_type,
        payload_json=payload.payload,
        status="draft",
    )
    db.add(draft)
    db.commit()
    db.refresh(draft)
    return ActionRequestOut.model_validate(draft)


@router.patch("/{action_id}", response_model=ActionRequestOut)
def update_action_draft(
    action_id: int,
    payload: ActionDraftUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ActionRequestOut:
    """Edit an unconfirmed action draft payload."""
    req = _get_owned_action(db, action_id, current_user)
    if req.status != "draft":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only draft requests can be edited",
        )
    req.payload_json = payload.payload
    db.commit()
    db.refresh(req)
    return ActionRequestOut.model_validate(req)


@router.post("/{action_id}/confirm", response_model=ActionRequestOut)
def confirm_action(
    action_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ActionRequestOut:
    """Explicitly confirm a draft, submit to MockHRISProvider, and record an audit log entry."""
    req = _get_owned_action(db, action_id, current_user)
    if req.status != "draft":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Action is already {req.status}",
        )

    hris = get_hris_provider()
    if req.action_type == "leave_request":
        ref_id = hris.submit_leave_request(req.payload_json)
    elif req.action_type == "onboarding_checklist":
        ref_id = hris.submit_onboarding_checklist(req.payload_json)
    else:
        ref_id = hris.submit_hr_ticket(req.payload_json)

    req.status = "confirmed"
    req.external_ref_id = ref_id
    req.confirmed_at = datetime.now(timezone.utc)

    record_audit(
        db,
        actor_user_id=current_user.id,
        action="action_confirmed",
        target_type="action_request",
        target_id=req.id,
        details={"action_type": req.action_type, "external_ref_id": ref_id},
    )
    db.commit()
    db.refresh(req)
    return ActionRequestOut.model_validate(req)


@router.post("/{action_id}/cancel", response_model=ActionRequestOut)
def cancel_action(
    action_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ActionRequestOut:
    """Cancel an unconfirmed draft without calling the HRIS provider."""
    req = _get_owned_action(db, action_id, current_user)
    if req.status != "draft":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Action is already {req.status}",
        )
    req.status = "cancelled"
    record_audit(
        db,
        actor_user_id=current_user.id,
        action="action_cancelled",
        target_type="action_request",
        target_id=req.id,
        details={"action_type": req.action_type},
    )
    db.commit()
    db.refresh(req)
    return ActionRequestOut.model_validate(req)
