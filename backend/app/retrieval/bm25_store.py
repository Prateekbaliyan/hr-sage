"""BM25 keyword index backed by JSON chunk storage and rank_bm25."""

import json
import re
from pathlib import Path
from rank_bm25 import BM25Okapi

from app.config import get_settings
from app.ingestion.chunker import PolicyChunk

TOKEN_RE = re.compile(r"[a-z0-9]+")


def _tokenize(text: str) -> list[str]:
    return TOKEN_RE.findall(text.lower())


def _store_path() -> Path:
    bm25_dir = get_settings().data_dir / "bm25"
    bm25_dir.mkdir(parents=True, exist_ok=True)
    return bm25_dir / "chunks.json"


def _load_records() -> list[dict]:
    path = _store_path()
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


def _save_records(records: list[dict]) -> None:
    _store_path().write_text(json.dumps(records, ensure_ascii=False), encoding="utf-8")


def upsert_version_chunks(version_id: int, chunks: list[PolicyChunk]) -> None:
    """Replace all BM25 chunks for version_id and persist."""
    records = [r for r in _load_records() if r["metadata"].get("version_id") != version_id]
    for c in chunks:
        records.append({"chunk_id": c.chunk_id, "text": c.text, "metadata": c.metadata})
    _save_records(records)


def delete_version_chunks(version_id: int) -> None:
    """Remove all BM25 chunks belonging to version_id."""
    records = [r for r in _load_records() if r["metadata"].get("version_id") != version_id]
    _save_records(records)


def update_version_metadata(version_id: int, status: str, access_level: str) -> None:
    """Update status and access_level on persisted BM25 chunks for a version."""
    records = _load_records()
    changed = False
    for r in records:
        if r["metadata"].get("version_id") == version_id:
            r["metadata"]["status"] = status
            r["metadata"]["access_level"] = access_level
            changed = True
    if changed:
        _save_records(records)


def reset_bm25_store() -> None:
    """Delete all stored BM25 chunks."""
    path = _store_path()
    if path.exists():
        path.unlink()


def query_bm25(
    query: str,
    allowed_access_levels: list[str],
    domain: str | None = None,
    include_superseded: bool = False,
    top_k: int = 12,
) -> list[dict]:
    """Score filtered policy chunks with BM25Okapi."""
    records = _load_records()
    filtered = [
        r
        for r in records
        if r["metadata"].get("access_level") in allowed_access_levels
        and (domain is None or r["metadata"].get("domain") == domain)
        and (include_superseded or r["metadata"].get("status") == "active")
    ]
    if not filtered:
        return []

    q_tokens = _tokenize(query)
    if not q_tokens:
        return []

    corpus_tokens = [
        _tokenize(f"{r['metadata'].get('document_title', '')} {r['metadata'].get('section', '')} {r['text']}")
        for r in filtered
    ]
    bm25 = BM25Okapi(corpus_tokens)
    scores = bm25.get_scores(q_tokens)

    scored = [
        {
            "chunk_id": rec["chunk_id"],
            "text": rec["text"],
            "metadata": rec["metadata"],
            "bm25_score": round(float(score), 4),
        }
        for rec, score in zip(filtered, scores)
        if score > 0
    ]
    scored.sort(key=lambda item: item["bm25_score"], reverse=True)
    return scored[:top_k]
