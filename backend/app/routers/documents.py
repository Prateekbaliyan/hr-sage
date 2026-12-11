"""Policy library, upload, OCR inspection/re-run, and indexing endpoints."""

import mimetypes
from pathlib import Path
import uuid
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, joinedload

from app.audit import record_audit
from app.auth import allowed_access_levels_for_user, get_current_user, require_roles
from app.config import get_settings
from app.database import get_db
from app.ingestion.diff import compute_policy_diff
from app.ingestion.pipeline import index_unindexed_versions, ingest_document_version
from app.memory import record_memory_stage
from app.models import Document, DocumentVersion, User
from app.retrieval import bm25_store, vector_store
from app.schemas import (
    DocumentOut,
    DocumentUploadResponse,
    DocumentVersionOut,
    OcrPageOut,
    OcrPreviewResponse,
    RerunOcrRequest,
    VersionUpdateRequest,
)
from app.settings_store import get_runtime_settings

router = APIRouter(prefix="/api/documents", tags=["documents"])

SUPPORTED_EXTS = {"pdf", "docx", "png", "jpg", "jpeg"}


@router.get("", response_model=list[DocumentOut])
def list_documents(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[DocumentOut]:
    """List policy documents the current user is authorized to view."""
    allowed_levels = allowed_access_levels_for_user(current_user)
    docs = (
        db.query(Document)
        .options(joinedload(Document.versions))
        .filter(Document.access_level.in_(allowed_levels))
        .order_by(Document.domain.asc(), Document.title.asc())
        .all()
    )
    return [DocumentOut.model_validate(doc) for doc in docs]


@router.get("/{document_id}/versions", response_model=list[DocumentVersionOut])
def list_document_versions(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[DocumentVersionOut]:
    """List all versions of a document after checking access level."""
    doc = (
        db.query(Document)
        .options(joinedload(Document.versions))
        .filter(Document.id == document_id)
        .first()
    )
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    if doc.access_level not in allowed_access_levels_for_user(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view this document",
        )
    return [DocumentVersionOut.model_validate(v) for v in doc.versions]


@router.post("/upload", response_model=DocumentUploadResponse)
async def upload_document(
    file: UploadFile = File(...),
    title: str = Form(...),
    domain: str = Form(...),
    version_label: str = Form("v1"),
    effective_date: str = Form(...),
    access_level: str = Form("all"),
    supersede_previous: bool = Form(True),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("hr", "admin")),
) -> DocumentUploadResponse:
    """Upload a PDF, DOCX, PNG, or JPG policy, run OCR where needed, and index chunks."""
    orig_name = Path(file.filename or "policy.pdf").name
    ext = Path(orig_name).suffix.lower().lstrip(".")
    if ext not in SUPPORTED_EXTS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '.{ext}'. Allowed: {sorted(SUPPORTED_EXTS)}",
        )

    settings = get_settings()
    max_bytes = max(1, int(settings.max_upload_mb)) * 1024 * 1024
    chunks: list[bytes] = []
    total_read = 0
    while True:
        part = await file.read(1024 * 1024)
        if not part:
            break
        total_read += len(part)
        if total_read > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"Uploaded file exceeds maximum allowed size of {settings.max_upload_mb} MB",
            )
        chunks.append(part)

    safe_name = f"{uuid.uuid4().hex[:8]}_{orig_name}"
    dest_path = settings.uploads_dir / safe_name
    dest_path.write_bytes(b"".join(chunks))
    chunks.clear()

    if ext == "pdf":
        import pymupdf

        with pymupdf.open(str(dest_path)) as pdf_doc:
            page_count = len(pdf_doc)
        if page_count > int(settings.max_pdf_pages):
            dest_path.unlink(missing_ok=True)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"PDF has {page_count} pages, exceeding the limit of {settings.max_pdf_pages} pages",
            )

    doc = db.query(Document).filter(Document.title.ilike(title.strip())).first()
    if doc is None:
        doc = Document(
            title=title.strip(),
            domain=domain.strip(),
            access_level=access_level.strip(),
        )
        db.add(doc)
        db.flush()
    else:
        doc.domain = domain.strip()
        doc.access_level = access_level.strip()
        if supersede_previous:
            for prev in doc.versions:
                if prev.status == "active":
                    prev.status = "superseded"
                    vector_store.update_version_metadata(prev.id, "superseded", doc.access_level)
                    bm25_store.update_version_metadata(prev.id, "superseded", doc.access_level)

    version = DocumentVersion(
        document_id=doc.id,
        version_label=version_label.strip(),
        file_name=orig_name,
        file_path=str(dest_path.resolve()),
        file_type=ext,
        effective_date=effective_date.strip(),
        status="active",
        uploaded_by=current_user.id,
    )
    db.add(version)
    db.flush()

    result = ingest_document_version(db, version)
    diff_summary = compute_policy_diff(db, version)
    record_audit(
        db,
        actor_user_id=current_user.id,
        action="doc_upload",
        target_type="document_version",
        target_id=version.id,
        details={
            "title": doc.title,
            "version": version.version_label,
            "has_ocr": result["has_ocr"],
            "avg_ocr_confidence": result["avg_ocr_confidence"],
            "chunk_count": result["chunk_count"],
            "has_previous_diff": diff_summary.get("has_previous_version", False),
        },
    )
    db.commit()
    record_memory_stage("ocr_upload", f"{orig_name} (ocr={result['has_ocr']}, chunks={result['chunk_count']})")

    return DocumentUploadResponse(
        document_id=doc.id,
        version_id=version.id,
        title=doc.title,
        version_label=version.version_label,
        chunk_count=result["chunk_count"],
        has_ocr=result["has_ocr"],
        avg_ocr_confidence=result["avg_ocr_confidence"],
        low_ocr_warning=result["low_ocr_warning"],
        ocr_pages=[OcrPageOut(**p) for p in result["ocr_pages"]],
    )


@router.get("/versions/{version_id}/download")
def download_document_version(
    version_id: int,
    inline: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Download or view a policy document version file with backend RBAC enforcement."""
    version = db.query(DocumentVersion).filter(DocumentVersion.id == version_id).first()
    if version is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Version not found")
    if version.document.access_level not in allowed_access_levels_for_user(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this file",
        )

    file_path = Path(version.file_path)
    if not file_path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found on disk")

    media_type, _ = mimetypes.guess_type(version.file_name)
    disposition = "inline" if inline else "attachment"
    return FileResponse(
        path=str(file_path),
        media_type=media_type or "application/octet-stream",
        headers={"Content-Disposition": f'{disposition}; filename="{version.file_name}"'},
    )


@router.get("/versions/{version_id}/diff")
def get_version_diff(
    version_id: int,
    compare_to_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    """Return Policy Change Intelligence section-by-section diff and conflict report."""
    version = db.query(DocumentVersion).filter(DocumentVersion.id == version_id).first()
    if version is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Version not found")
    if version.document.access_level not in allowed_access_levels_for_user(current_user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

    old_ver = db.get(DocumentVersion, compare_to_id) if compare_to_id else None
    diff = compute_policy_diff(db, version, old_version=old_ver)
    db.commit()
    return {
        "document_title": version.document.title,
        "version_id": version.id,
        **diff,
    }


@router.get("/versions/{version_id}/ocr-preview", response_model=OcrPreviewResponse)
def get_ocr_preview(
    version_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("hr", "admin")),
) -> OcrPreviewResponse:
    """Preview per-page extracted text, OCR flag, and confidence for a version."""
    version = db.query(DocumentVersion).filter(DocumentVersion.id == version_id).first()
    if version is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Version not found")

    if not version.is_indexed or version.ocr_pages_json is None:
        ingest_document_version(db, version)
        db.commit()

    cfg = get_runtime_settings(db)
    threshold = float(cfg["ocr_low_confidence_threshold"])
    low_warning = bool(
        version.has_ocr
        and version.avg_ocr_confidence is not None
        and version.avg_ocr_confidence < threshold
    )
    pages = [OcrPageOut(**p) for p in (version.ocr_pages_json or [])]
    return OcrPreviewResponse(
        version_id=version.id,
        file_name=version.file_name,
        has_ocr=version.has_ocr,
        avg_ocr_confidence=version.avg_ocr_confidence,
        low_ocr_warning=low_warning,
        low_confidence_threshold=threshold,
        pages=pages,
    )


@router.post("/versions/{version_id}/rerun-ocr", response_model=OcrPreviewResponse)
def rerun_ocr(
    version_id: int,
    payload: RerunOcrRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("hr", "admin")),
) -> OcrPreviewResponse:
    """Re-run OCR with custom DPI/language/threshold and re-index the version."""
    version = db.query(DocumentVersion).filter(DocumentVersion.id == version_id).first()
    if version is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Version not found")

    result = ingest_document_version(
        db,
        version,
        ocr_dpi=payload.ocr_dpi,
        ocr_language=payload.ocr_language,
        min_chars_per_page=payload.min_chars_per_page,
    )
    record_audit(
        db,
        actor_user_id=current_user.id,
        action="ocr_rerun",
        target_type="document_version",
        target_id=version.id,
        details={
            "dpi": payload.ocr_dpi,
            "language": payload.ocr_language,
            "avg_ocr_confidence": result["avg_ocr_confidence"],
        },
    )
    db.commit()

    cfg = get_runtime_settings(db)
    return OcrPreviewResponse(
        version_id=version.id,
        file_name=version.file_name,
        has_ocr=result["has_ocr"],
        avg_ocr_confidence=result["avg_ocr_confidence"],
        low_ocr_warning=result["low_ocr_warning"],
        low_confidence_threshold=float(cfg["ocr_low_confidence_threshold"]),
        pages=[OcrPageOut(**p) for p in result["ocr_pages"]],
    )


@router.patch("/versions/{version_id}", response_model=DocumentVersionOut)
def update_version(
    version_id: int,
    payload: VersionUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("hr", "admin")),
) -> DocumentVersionOut:
    """Update version status (active/superseded) or document access level and sync indexes."""
    version = db.query(DocumentVersion).filter(DocumentVersion.id == version_id).first()
    if version is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Version not found")

    if payload.status is not None:
        version.status = payload.status
    if payload.access_level is not None:
        version.document.access_level = payload.access_level

    vector_store.update_version_metadata(
        version.id, version.status, version.document.access_level
    )
    bm25_store.update_version_metadata(
        version.id, version.status, version.document.access_level
    )
    record_audit(
        db,
        actor_user_id=current_user.id,
        action="doc_version_status",
        target_type="document_version",
        target_id=version.id,
        details={"status": version.status, "access_level": version.document.access_level},
    )
    db.commit()
    db.refresh(version)
    return DocumentVersionOut.model_validate(version)


@router.post("/versions/{version_id}/reindex")
def reindex_version(
    version_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin")),
) -> dict:
    """Re-parse and re-index a single document version."""
    version = db.query(DocumentVersion).filter(DocumentVersion.id == version_id).first()
    if version is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Version not found")
    result = ingest_document_version(db, version)
    record_audit(
        db,
        actor_user_id=current_user.id,
        action="doc_reindex",
        target_type="document_version",
        target_id=version.id,
        details={"chunk_count": result["chunk_count"]},
    )
    db.commit()
    return result


@router.post("/index-pending")
def index_pending_documents(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("hr", "admin")),
) -> dict:
    """Index any unindexed seeded policy versions."""
    count = index_unindexed_versions(db)
    return {"indexed_versions": count}
