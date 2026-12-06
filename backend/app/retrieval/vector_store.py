"""Chroma persistent vector store with server-side RBAC and status filtering."""

from app.config import get_settings
from app.ingestion.chunker import PolicyChunk

_client = None
_collection = None


def _get_collection():
    global _client, _collection
    if _collection is None:
        import chromadb

        chroma_dir = get_settings().data_dir / "chroma"
        chroma_dir.mkdir(parents=True, exist_ok=True)
        _client = chromadb.PersistentClient(path=str(chroma_dir))
        _collection = _client.get_or_create_collection(
            name="hr_policies",
            metadata={"hnsw:space": "cosine"},
            embedding_function=None,
        )
    return _collection


def upsert_chunks(chunks: list[PolicyChunk], embeddings: list[list[float]]) -> None:
    """Insert or update chunk vectors and metadata in Chroma."""
    if not chunks:
        return
    col = _get_collection()
    col.upsert(
        ids=[c.chunk_id for c in chunks],
        documents=[c.text for c in chunks],
        embeddings=embeddings,
        metadatas=[c.metadata for c in chunks],
    )


def delete_version_chunks(version_id: int) -> None:
    """Remove all indexed vector chunks belonging to a DocumentVersion."""
    col = _get_collection()
    col.delete(where={"version_id": version_id})


def update_version_metadata(version_id: int, status: str, access_level: str) -> None:
    """Update status and access_level on existing Chroma chunks for a version."""
    col = _get_collection()
    existing = col.get(where={"version_id": version_id}, include=["metadatas"])
    ids = existing.get("ids") or []
    metadatas = existing.get("metadatas") or []
    if not ids:
        return
    updated = []
    for meta in metadatas:
        m = dict(meta)
        m["status"] = status
        m["access_level"] = access_level
        updated.append(m)
    col.update(ids=ids, metadatas=updated)


def query_vectors(
    query_embedding: list[float],
    allowed_access_levels: list[str],
    domain: str | None = None,
    include_superseded: bool = False,
    top_k: int = 12,
) -> list[dict]:
    """Query Chroma for semantically similar chunks allowed for the current user."""
    col = _get_collection()
    total = col.count()
    if total == 0 or not allowed_access_levels:
        return []

    clauses: list[dict] = [{"access_level": {"$in": allowed_access_levels}}]
    if domain:
        clauses.append({"domain": domain})
    if not include_superseded:
        clauses.append({"status": "active"})

    where_filter = clauses[0] if len(clauses) == 1 else {"$and": clauses}
    res = col.query(
        query_embeddings=[query_embedding],
        n_results=min(top_k, total),
        where=where_filter,
        include=["documents", "metadatas", "distances"],
    )

    ids = (res.get("ids") or [[]])[0]
    docs = (res.get("documents") or [[]])[0]
    metas = (res.get("metadatas") or [[]])[0]
    dists = (res.get("distances") or [[]])[0]

    hits: list[dict] = []
    for cid, text, meta, dist in zip(ids, docs, metas, dists):
        # Convert cosine distance [0, 2] to similarity [0, 1]
        similarity = max(0.0, round(1.0 - float(dist), 4))
        hits.append(
            {
                "chunk_id": cid,
                "text": text,
                "metadata": meta,
                "vector_score": similarity,
            }
        )
    return hits


def reset_vector_store() -> None:
    """Clear all vectors from the Chroma collection (used by reset/re-seed scripts)."""
    global _collection
    col = _get_collection()
    if _client is not None:
        _client.delete_collection("hr_policies")
        _collection = _client.get_or_create_collection(
            name="hr_policies",
            metadata={"hnsw:space": "cosine"},
            embedding_function=None,
        )
