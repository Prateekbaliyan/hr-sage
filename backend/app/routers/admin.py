"""Admin-only endpoints: users & roles, filterable audit log, and system settings."""

from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from app.audit import record_audit
from app.auth import hash_password, require_roles
from app.database import get_db
from app.eval.runner import evaluation_to_csv, run_evaluation_suite
from app.memory import get_memory_report
from app.models import AppSetting, AuditLog, User
from app.schemas import AuditLogOut, SettingsPayload, UserCreate, UserOut, UserUpdate
from app.settings_store import get_runtime_settings

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/memory")
def get_admin_memory_stats(
    _: User = Depends(require_roles("admin")),
) -> dict:
    """Return current process RSS memory and lifecycle checkpoints (Admin only)."""
    return get_memory_report()


@router.get("/users", response_model=list[UserOut])
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
) -> list[UserOut]:
    """Return all users (Admin only)."""
    users = db.query(User).order_by(User.id.asc()).all()
    return [UserOut.model_validate(u) for u in users]


@router.post("/users", response_model=UserOut)
def create_user(
    payload: UserCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> UserOut:
    """Create a synthetic user account (Admin only)."""
    email = payload.email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email already exists")

    user = User(
        email=email,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role=payload.role,
        employment_type=payload.employment_type,
        location=payload.location,
        job_title=payload.job_title,
        is_active=True,
    )
    db.add(user)
    db.flush()
    record_audit(
        db,
        actor_user_id=current_user.id,
        action="user_created",
        target_type="user",
        target_id=user.id,
        details={"role": user.role, "employment_type": user.employment_type},
    )
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> UserOut:
    """Update a user's role, employment_type, location, or active status (Admin only)."""
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if payload.role is not None:
        target.role = payload.role
    if payload.employment_type is not None:
        target.employment_type = payload.employment_type
    if payload.location is not None:
        target.location = payload.location
    if payload.job_title is not None:
        target.job_title = payload.job_title
    if payload.is_active is not None:
        target.is_active = payload.is_active

    record_audit(
        db,
        actor_user_id=current_user.id,
        action="user_updated",
        target_type="user",
        target_id=target.id,
        details={"role": target.role, "is_active": target.is_active},
    )
    db.commit()
    db.refresh(target)
    return UserOut.model_validate(target)


@router.get("/audit", response_model=list[AuditLogOut])
def list_audit_logs(
    action: str | None = None,
    actor_user_id: int | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    limit: int = 150,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
) -> list[AuditLogOut]:
    """Return filterable audit records by user, action, and date range (Admin only)."""
    query = db.query(AuditLog)
    if action:
        query = query.filter(AuditLog.action == action)
    if actor_user_id is not None:
        query = query.filter(AuditLog.actor_user_id == actor_user_id)
    if date_from:
        try:
            dt_from = datetime.fromisoformat(date_from)
            query = query.filter(AuditLog.created_at >= dt_from)
        except ValueError:
            pass
    if date_to:
        try:
            dt_to = datetime.fromisoformat(f"{date_to}T23:59:59")
            query = query.filter(AuditLog.created_at <= dt_to)
        except ValueError:
            pass

    logs = query.order_by(AuditLog.created_at.desc()).limit(min(limit, 500)).all()
    return [AuditLogOut.model_validate(item) for item in logs]


@router.get("/settings", response_model=SettingsPayload)
def get_system_settings(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin")),
) -> SettingsPayload:
    """Return current runtime configuration (Admin only)."""
    return SettingsPayload(**get_runtime_settings(db))


@router.post("/eval/run")
def run_eval_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> dict:
    """Run the built-in evaluation suite and return metrics + per-case table (Admin only)."""
    report = run_evaluation_suite(db, current_user)
    record_audit(
        db,
        actor_user_id=current_user.id,
        action="eval_run",
        target_type="eval_suite",
        target_id="test_cases.json",
        details={"passed": report["passed_cases"], "total": report["total_cases"]},
    )
    db.commit()
    return report


@router.get("/eval/export.csv")
def export_eval_csv(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> PlainTextResponse:
    """Run evaluation suite and return CSV file for report pasting (Admin only)."""
    report = run_evaluation_suite(db, current_user)
    csv_text = evaluation_to_csv(report)
    return PlainTextResponse(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="hr-sage-eval-results.csv"'},
    )


@router.put("/settings", response_model=SettingsPayload)
def update_system_settings(
    payload: SettingsPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> SettingsPayload:
    """Persist updated runtime settings in SQLite and record audit event (Admin only)."""
    data = payload.model_dump()
    for key, val in data.items():
        row = db.get(AppSetting, key)
        if row is None:
            db.add(AppSetting(key=key, value_json={"value": val}))
        else:
            row.value_json = {"value": val}

    record_audit(
        db,
        actor_user_id=current_user.id,
        action="settings_updated",
        target_type="app_settings",
        target_id="global",
        details={
            "sufficiency_threshold": payload.sufficiency_threshold,
            "max_investigation_rounds": payload.max_investigation_rounds,
            "llm_provider": payload.llm_provider,
            "ocr_dpi": payload.ocr_dpi,
        },
    )
    db.commit()
    return SettingsPayload(**get_runtime_settings(db))


@router.post("/eval/run")
def run_eval_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> dict:
    """Run the built-in evaluation suite and return metrics + per-case table (Admin only)."""
    report = run_evaluation_suite(db, current_user)
    record_audit(
        db,
        actor_user_id=current_user.id,
        action="eval_run",
        target_type="eval_suite",
        target_id="test_cases.json",
        details={"passed": report["passed_cases"], "total": report["total_cases"]},
    )
    db.commit()
    return report


@router.get("/eval/export.csv")
def export_eval_csv(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> PlainTextResponse:
    """Run evaluation suite and return CSV file for report pasting (Admin only)."""
    report = run_evaluation_suite(db, current_user)
    csv_text = evaluation_to_csv(report)
    return PlainTextResponse(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="hr-sage-eval-results.csv"'},
    )
