"""Chat conversations, live SSE agent trace streaming, and trace JSON export."""

import json
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, joinedload

from app.agents.graph import stream_agent_workflow
from app.auth import get_current_user
from app.database import get_db
from app.ingestion.pipeline import index_unindexed_versions
from app.models import Conversation, Message, QueryLog, User
from app.schemas import (
    ChatAskRequest,
    ContextOverrideRequest,
    ConversationCreate,
    ConversationDetailOut,
    ConversationOut,
    MessageOut,
)

router = APIRouter(prefix="/api/chat", tags=["chat"])


def _get_owned_conversation(db: Session, conv_id: int, user: User) -> Conversation:
    conv = (
        db.query(Conversation)
        .options(joinedload(Conversation.messages))
        .filter(Conversation.id == conv_id)
        .first()
    )
    if conv is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    if conv.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    return conv


def _sse_event(event: str, payload: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(payload, default=str)}\n\n"


@router.get("/conversations", response_model=list[ConversationOut])
def list_conversations(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[ConversationOut]:
    """List conversations belonging to the current user."""
    rows = (
        db.query(Conversation)
        .filter(Conversation.user_id == current_user.id)
        .order_by(Conversation.updated_at.desc())
        .all()
    )
    return [ConversationOut.model_validate(c) for c in rows]


@router.post("/conversations", response_model=ConversationOut)
def create_conversation(
    payload: ConversationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ConversationOut:
    """Start a new conversation thread for the authenticated user."""
    conv = Conversation(
        user_id=current_user.id,
        title=payload.title.strip() or "New HR Inquiry",
        context_override_json=payload.context_override,
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return ConversationOut.model_validate(conv)


@router.get("/conversations/{conv_id}", response_model=ConversationDetailOut)
def get_conversation(
    conv_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ConversationDetailOut:
    """Fetch a conversation and its messages."""
    conv = _get_owned_conversation(db, conv_id, current_user)
    return ConversationDetailOut.model_validate(conv)


@router.patch("/conversations/{conv_id}/context", response_model=ConversationOut)
def update_conversation_context(
    conv_id: int,
    payload: ContextOverrideRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ConversationOut:
    """Update editable employee context chips (employment_type, location, job_title)."""
    conv = _get_owned_conversation(db, conv_id, current_user)
    current = dict(conv.context_override_json or {})
    if payload.employment_type is not None:
        current["employment_type"] = payload.employment_type
    if payload.location is not None:
        current["location"] = payload.location
    if payload.job_title is not None:
        current["job_title"] = payload.job_title
    conv.context_override_json = current
    db.commit()
    db.refresh(conv)
    return ConversationOut.model_validate(conv)


@router.post("/conversations/{conv_id}/stream")
def stream_chat_turn(
    conv_id: int,
    payload: ChatAskRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> StreamingResponse:
    """Run the LangGraph agent pipeline and stream execution trace steps over SSE."""
    conv = _get_owned_conversation(db, conv_id, current_user)

    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Question is empty")

    if conv.title == "New HR Inquiry" and len(conv.messages) == 0:
        conv.title = question[:72]

    user_msg = Message(
        conversation_id=conv.id,
        sender="user",
        content=question,
    )
    db.add(user_msg)
    db.flush()

    merged_override = dict(conv.context_override_json or {})
    if payload.context_override:
        merged_override.update(payload.context_override)

    def event_generator():
        yield ": connected\n\n"
        index_unindexed_versions(db)
        final_state: dict | None = None
        for event_name, event_data in stream_agent_workflow(
            question=question,
            user=current_user,
            db=db,
            conversation_id=conv.id,
            context_override=merged_override,
        ):
            if event_name == "trace_step":
                yield _sse_event("trace_step", event_data)
            elif event_name == "final":
                final_state = event_data

        if final_state is None:
            yield _sse_event("error", {"detail": "Agent pipeline produced no final state"})
            return

        ver = final_state.get("verification", {})
        trace_payload = {
            "steps": final_state.get("trace_steps", []),
            "verification": ver,
            "decision": final_state.get("decision"),
            "language": {
                "detected_language": final_state.get("detected_language", "en"),
                "confidence": final_state.get("language_confidence", 0.0),
                "method": final_state.get("detection_method", "script_heuristic"),
                "fallback_used": bool(final_state.get("language_fallback_used", False)),
                "is_greeting": bool(final_state.get("is_greeting", False)),
            },
        }
        draft = final_state.get("action_draft")

        assistant_msg = Message(
            conversation_id=conv.id,
            sender="assistant",
            content=final_state.get("answer", ""),
            decision=final_state.get("decision"),
            citations_json=final_state.get("citations", []),
            trace_json=trace_payload,
            clarify_options_json=final_state.get("clarify_options", []),
            action_draft_id=draft["id"] if draft else None,
        )
        db.add(assistant_msg)
        db.flush()

        # Log anonymized query for HR FAQ Insights (without user_id)
        domain = final_state.get("domain", "unknown") or "unknown"
        db.add(
            QueryLog(
                topic_domain=domain,
                normalized_question=question.lower()[:480],
                raw_question=question,
                decision=final_state.get("decision", "ANSWER"),
                sufficiency_score=float(ver.get("sufficiency_score", 0.0)),
                escalated=final_state.get("decision") == "ESCALATE",
                cluster_label=domain.replace("_", " ").title(),
            )
        )
        db.commit()
        db.refresh(assistant_msg)

        msg_dict = MessageOut.model_validate(assistant_msg).model_dump(mode="json")
        yield _sse_event(
            "complete",
            {
                "message": msg_dict,
                "action_draft": draft,
                "escalated_ticket_id": final_state.get("escalated_ticket_id"),
            },
        )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/messages/{message_id}/trace")
def export_message_trace(
    message_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    """Export the full JSON execution trace for a message."""
    msg = db.get(Message, message_id)
    if msg is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found")
    conv = db.get(Conversation, msg.conversation_id)
    if conv is None or (conv.user_id != current_user.id and current_user.role not in ("hr", "admin")):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    return {
        "message_id": msg.id,
        "decision": msg.decision,
        "trace": msg.trace_json or {"steps": []},
        "citations": msg.citations_json or [],
    }
