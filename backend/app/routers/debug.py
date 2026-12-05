"""Phase 2 retrieval debug endpoint for inspecting hybrid search scores and OCR metadata."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.auth import get_current_user
from app.ingestion.pipeline import index_unindexed_versions
from app.models import User
from app.retrieval.hybrid import hybrid_search
from app.schemas import RetrievalDebugRequest, RetrievalDebugResponse, RetrievalHitOut

router = APIRouter(prefix="/api/debug", tags=["debug"])


@router.post("/retrieve", response_model=RetrievalDebugResponse)
def debug_retrieve(
    payload: RetrievalDebugRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> RetrievalDebugResponse:
    """Run hybrid BM25 + Chroma RRF search as current_user and return ranked passages."""
    index_unindexed_versions(db)
    hits = hybrid_search(
        query=payload.query,
        user=current_user,
        domain=payload.domain or None,
        include_superseded=payload.include_superseded,
        top_k=payload.top_k,
    )
    return RetrievalDebugResponse(
        query=payload.query,
        total_hits=len(hits),
        hits=[RetrievalHitOut(**h) for h in hits],
    )
