"""End-to-end document ingestion pipeline: parse -> OCR -> chunk -> embed -> Chroma & BM25."""

import gc
from pathlib import Path
from sqlalchemy.orm import Session

from app.ingestion.chunker import chunk_extracted_pages
from app.ingestion.parser import ExtractedPage, parse_document_pages
from app.memory import record_memory_stage
from app.models import Document, DocumentVersion
from app.retrieval import bm25_store, vector_store
from app.retrieval.embeddings import embed_texts
from app.settings_store import get_runtime_settings


def _summarize_ocr(pages: list[ExtractedPage]) -> tuple[bool, float | None, list[dict]]:
    ocr_pages = [p for p in pages if p.ocr]
    has_ocr = len(ocr_pages) > 0
    confs = [p.ocr_confidence for p in ocr_pages if p.ocr_confidence is not None]
    avg_conf = round(sum(confs) / len(confs), 1) if confs else None

    serialized = [
        {
            "page_number": p.page_number,
            "ocr": p.ocr,
            "ocr_confidence": p.ocr_confidence,
            "ocr_engine": p.ocr_engine,
            "char_count": p.char_count,
            "text": p.text,
        }
        for p in pages
    ]
    return has_ocr, avg_conf, serialized


def ingest_document_version(
    db: Session,
    version: DocumentVersion,
    ocr_dpi: int | None = None,
    ocr_language: str | None = None,
    min_chars_per_page: int | None = None,
    force_rapidocr: bool = False,
) -> dict:
    """Parse, OCR, chunk, embed, and index a DocumentVersion in Chroma and BM25."""
    doc: Document = version.document
    file_path = Path(version.file_path)
    if not file_path.exists():
        raise FileNotFoundError(f"Policy file missing at {file_path}")

    cfg = get_runtime_settings(db)
    dpi = ocr_dpi if ocr_dpi is not None else int(cfg["ocr_dpi"])
    lang = ocr_language if ocr_language is not None else str(cfg["ocr_language"])
    min_chars = (
        min_chars_per_page
        if min_chars_per_page is not None
        else int(cfg["ocr_min_chars_per_page"])
    )
    low_conf_threshold = float(cfg["ocr_low_confidence_threshold"])

    pages = parse_document_pages(
        file_path=file_path,
        min_chars_per_page=min_chars,
        ocr_dpi=dpi,
        ocr_language=lang,
        force_rapidocr=force_rapidocr,
    )
    has_ocr, avg_conf, ocr_pages_payload = _summarize_ocr(pages)

    chunks = chunk_extracted_pages(
        pages=pages,
        document_id=doc.id,
        version_id=version.id,
        document_title=doc.title,
        domain=doc.domain,
        version_label=version.version_label,
        effective_date=version.effective_date,
        status=version.status,
        access_level=doc.access_level,
    )

    # Replace any stale index entries for this version
    vector_store.delete_version_chunks(version.id)
    bm25_store.delete_version_chunks(version.id)

    if chunks:
        embeddings = embed_texts([c.text for c in chunks])
        vector_store.upsert_chunks(chunks, embeddings)
        bm25_store.upsert_version_chunks(version.id, chunks)
        del embeddings

    chunk_count = len(chunks)
    del pages
    del chunks
    gc.collect()

    version.has_ocr = has_ocr
    version.avg_ocr_confidence = avg_conf
    version.ocr_pages_json = ocr_pages_payload
    version.is_indexed = True
    db.flush()

    low_ocr_warning = bool(has_ocr and avg_conf is not None and avg_conf < low_conf_threshold)
    return {
        "version_id": version.id,
        "chunk_count": chunk_count,
        "has_ocr": has_ocr,
        "avg_ocr_confidence": avg_conf,
        "low_ocr_warning": low_ocr_warning,
        "ocr_pages": ocr_pages_payload,
    }


def index_unindexed_versions(db: Session, limit: int | None = None) -> int:
    """Index pending DocumentVersion rows incrementally with per-version commits and GC."""
    query = (
        db.query(DocumentVersion)
        .filter(DocumentVersion.is_indexed.is_(False))
        .order_by(DocumentVersion.id.asc())
    )
    if limit is not None and limit > 0:
        query = query.limit(limit)

    pending_ids = [row[0] for row in query.with_entities(DocumentVersion.id).all()]
    indexed_count = 0
    for version_id in pending_ids:
        ver = db.get(DocumentVersion, version_id)
        if ver is not None and Path(ver.file_path).exists():
            ingest_document_version(db, ver)
            db.commit()
            indexed_count += 1
            gc.collect()
    record_memory_stage("indexing", f"versions={indexed_count}")
    return indexed_count
