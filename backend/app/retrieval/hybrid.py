"""Hybrid retrieval merging BM25 and Chroma semantic results via Reciprocal Rank Fusion."""

from app.auth import allowed_access_levels_for_user
from app.models import User
from app.retrieval.bm25_store import query_bm25
from app.retrieval.embeddings import embed_query
from app.retrieval.vector_store import query_vectors


def hybrid_search(
    query: str,
    user: User,
    domain: str | None = None,
    include_superseded: bool = False,
    top_k: int = 8,
    rrf_k: int = 60,
) -> list[dict]:
    """Run hybrid BM25 + semantic retrieval with RBAC filtering and RRF merging."""
    allowed_levels = allowed_access_levels_for_user(user)
    candidate_k = max(top_k * 2, 12)

    bm25_hits = query_bm25(
        query=query,
        allowed_access_levels=allowed_levels,
        domain=domain,
        include_superseded=include_superseded,
        top_k=candidate_k,
    )
    q_emb = embed_query(query)
    vector_hits = query_vectors(
        query_embedding=q_emb,
        allowed_access_levels=allowed_levels,
        domain=domain,
        include_superseded=include_superseded,
        top_k=candidate_k,
    )

    merged: dict[str, dict] = {}

    for rank, hit in enumerate(vector_hits, start=1):
        cid = hit["chunk_id"]
        entry = merged.setdefault(
            cid,
            {
                "chunk_id": cid,
                "text": hit["text"],
                "metadata": hit["metadata"],
                "vector_score": hit["vector_score"],
                "bm25_score": 0.0,
                "rrf_score": 0.0,
            },
        )
        entry["vector_score"] = hit["vector_score"]
        entry["rrf_score"] += 1.0 / (rrf_k + rank)

    for rank, hit in enumerate(bm25_hits, start=1):
        cid = hit["chunk_id"]
        entry = merged.setdefault(
            cid,
            {
                "chunk_id": cid,
                "text": hit["text"],
                "metadata": hit["metadata"],
                "vector_score": 0.0,
                "bm25_score": hit["bm25_score"],
                "rrf_score": 0.0,
            },
        )
        entry["bm25_score"] = hit["bm25_score"]
        entry["rrf_score"] += 1.0 / (rrf_k + rank)

    # Prefer active policy versions slightly when superseded versions are also searched
    results = list(merged.values())
    for item in results:
        if item["metadata"].get("status") == "active":
            item["rrf_score"] *= 1.15
        item["rrf_score"] = round(item["rrf_score"], 5)

    results.sort(key=lambda item: item["rrf_score"], reverse=True)
    return results[:top_k]
