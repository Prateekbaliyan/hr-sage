"""Authentication and demo-account endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.audit import record_audit
from app.auth import create_access_token, get_current_user, verify_password
from app.database import get_db
from app.models import User
from app.schemas import DemoAccountOut, LoginRequest, TokenResponse, UserOut
from app.seed import DEMO_ACCOUNTS

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.get("/demo-accounts", response_model=list[DemoAccountOut])
def list_demo_accounts() -> list[DemoAccountOut]:
    """Return synthetic demo credentials for quick-pick chips on the login page."""
    return [DemoAccountOut(**acc) for acc in DEMO_ACCOUNTS]


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Authenticate a user by email and password and issue a JWT."""
    user = db.query(User).filter(User.email == payload.email.strip().lower()).first()
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated",
        )
    record_audit(
        db,
        actor_user_id=user.id,
        action="login",
        target_type="user",
        target_id=user.id,
        details={"role": user.role},
    )
    db.commit()
    token = create_access_token(user)
    return TokenResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    """Return the currently authenticated user's profile."""
    return UserOut.model_validate(current_user)
