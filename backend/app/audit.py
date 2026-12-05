"""Audit logging helper with PII scrubbing."""

from sqlalchemy.orm import Session
from app.models import AuditLog

# Keys stripped from audit detail payloads to keep logs free of PII.
_REDACTED_KEYS = {"password", "hashed_password", "email", "phone", "address", "pan", "aadhaar"}


def _sanitize_details(details: dict | None) -> dict | None:
    if not details:
        return None
    return {
        k: ("[REDACTED]" if k.lower() in _REDACTED_KEYS else v)
        for k, v in details.items()
    }


def record_audit(
    db: Session,
    actor_user_id: int | None,
    action: str,
    target_type: str,
    target_id: str | int,
    details: dict | None = None,
) -> AuditLog:
    """Persist an operational audit event without committing caller transaction."""
    entry = AuditLog(
        actor_user_id=actor_user_id,
        action=action,
        target_type=target_type,
        target_id=str(target_id),
        details_json=_sanitize_details(details),
    )
    db.add(entry)
    return entry
