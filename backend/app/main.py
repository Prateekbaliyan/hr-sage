"""FastAPI application entrypoint for HR SAGE."""

import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database import Base, SessionLocal, engine
from app.memory import record_memory_stage
from app.routers import actions, admin, auth, chat, debug, documents, insights, tickets
from app.seed import seed_database


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize SQLite schema and seed metadata only (no bulk indexing at startup)."""
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    record_memory_stage("startup", "FastAPI lifespan ready (unindexed until demand/seed)")
    yield


app = FastAPI(
    title="HR SAGE — Enterprise HR Copilot",
    description="Policy-aware Agentic RAG Assistant with OCR, verification, and auditability.",
    version="0.1.0",
    lifespan=lifespan,
)

DEFAULT_CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "https://hr-sage-iota.vercel.app",
]

extra_origins = [
    origin.strip().rstrip("/")
    for origin in os.getenv("CORS_ORIGINS", "").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys([*DEFAULT_CORS_ORIGINS, *extra_origins])),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(chat.router)
app.include_router(actions.router)
app.include_router(documents.router)
app.include_router(tickets.router)
app.include_router(insights.router)
app.include_router(admin.router)
app.include_router(debug.router)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    """Simple liveness check."""
    return {"status": "ok", "service": "hr-sage-backend"}
