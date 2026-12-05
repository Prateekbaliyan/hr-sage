"""Local sentence-transformers embedding wrapper (no paid API key required)."""

from app.config import get_settings

_model = None


def _get_model():
    global _model
    if _model is None:
        from sentence_transformers import SentenceTransformer

        settings = get_settings()
        try:
            _model = SentenceTransformer(settings.embedding_model, local_files_only=True)
        except Exception:  # noqa: BLE001 — download once if not yet in local HF cache
            _model = SentenceTransformer(settings.embedding_model)
    return _model


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Compute normalized dense embeddings for a batch of passages."""
    if not texts:
        return []
    model = _get_model()
    vectors = model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
    return [vec.tolist() for vec in vectors]


def embed_query(query: str) -> list[float]:
    """Compute normalized dense embedding for a single search query."""
    return embed_texts([query])[0]
