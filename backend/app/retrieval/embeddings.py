"""Embedding wrapper supporting local SentenceTransformer, Gemini API, and light hashing."""

import logging
import math
import re
import zlib
import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)
_model = None
EMBED_DIM = 384


def _normalize(vec: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vec))
    if norm <= 1e-12:
        return [1.0 / math.sqrt(len(vec))] * len(vec)
    return [v / norm for v in vec]


def _light_embed_text(text: str) -> list[float]:
    """Deterministic 384-d hashed BoW + trigram embedding using < 1 MB RAM."""
    vec = [0.0] * EMBED_DIM
    tokens = re.findall(r"[a-z0-9]{2,}", text.lower())
    for tok in tokens:
        idx = zlib.crc32(tok.encode("utf-8")) % EMBED_DIM
        sign = 1.0 if (zlib.crc32((tok + "#s").encode("utf-8")) & 1) == 0 else -1.0
        vec[idx] += sign * 1.0
        if len(tok) >= 4:
            for i in range(len(tok) - 2):
                tri = tok[i : i + 3]
                t_idx = zlib.crc32(tri.encode("utf-8")) % EMBED_DIM
                vec[t_idx] += sign * 0.35
    return _normalize(vec)


def _light_embed_texts(texts: list[str]) -> list[list[float]]:
    return [_light_embed_text(t) for t in texts]


def _gemini_embed_texts(texts: list[str], api_key: str) -> list[list[float]]:
    """Call Gemini Embeddings REST API (384-d Matryoshka) with zero PyTorch memory overhead."""
    vectors: list[list[float]] = []
    batch_size = 40
    for model_id in ("gemini-embedding-001", "text-embedding-004"):
        vectors.clear()
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model_id}:batchEmbedContents?key={api_key}"
        )
        try:
            with httpx.Client(timeout=25.0) as client:
                for start in range(0, len(texts), batch_size):
                    chunk = texts[start : start + batch_size]
                    payload = {
                        "requests": [
                            {
                                "model": f"models/{model_id}",
                                "content": {"parts": [{"text": t or " "}]},
                                "outputDimensionality": EMBED_DIM,
                            }
                            for t in chunk
                        ]
                    }
                    resp = client.post(url, json=payload)
                    resp.raise_for_status()
                    items = resp.json().get("embeddings") or []
                    if len(items) != len(chunk):
                        raise ValueError("Mismatched embedding count from Gemini API")
                    for item in items:
                        vectors.append(_normalize(list(item["values"])))
            return vectors
        except Exception as exc:  # noqa: BLE001 — try fallback model or light embeddings
            logger.warning("Gemini embedding with %s failed: %s", model_id, exc)
    return _light_embed_texts(texts)


def _get_local_model():
    global _model
    if _model is None:
        from sentence_transformers import SentenceTransformer

        settings = get_settings()
        try:
            _model = SentenceTransformer(settings.embedding_model, local_files_only=True)
        except Exception:  # noqa: BLE001 — download once if not yet in local HF cache
            _model = SentenceTransformer(settings.embedding_model)
    return _model


def _resolve_provider() -> str:
    settings = get_settings()
    mode = (settings.embedding_provider or "auto").strip().lower()
    if mode == "auto":
        if settings.app_env.lower() == "production":
            return "gemini" if settings.gemini_api_key.strip() else "light"
        return "local"
    return mode


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Compute normalized dense embeddings using local, Gemini API, or light mode."""
    if not texts:
        return []
    settings = get_settings()
    provider = _resolve_provider()

    if provider == "light":
        return _light_embed_texts(texts)
    if provider == "gemini":
        key = settings.gemini_api_key.strip()
        if key:
            return _gemini_embed_texts(texts, key)
        return _light_embed_texts(texts)

    model = _get_local_model()
    vectors = model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
    return [vec.tolist() for vec in vectors]


def embed_query(query: str) -> list[float]:
    """Compute normalized dense embedding for a single search query."""
    return embed_texts([query])[0]
