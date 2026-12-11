"""Embedding wrapper using fastembed (ONNX) with selectable EMBEDDING_BACKEND."""

import gc
import logging
import math
import os
import re
import threading
import zlib

from app.config import get_settings
from app.memory import record_memory_stage

logger = logging.getLogger(__name__)
_model = None
_model_lock = threading.Lock()
_model_logged = False
EMBED_DIM = 384
DEFAULT_FASTEMBED_MODEL = "BAAI/bge-small-en-v1.5"


def is_embedding_model_loaded() -> bool:
    """Return True only after the local embedding model has been initialized."""
    return _model is not None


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
    """Call Gemini Embeddings REST API (384-d) with zero local model memory."""
    import httpx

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
        except Exception as exc:  # noqa: BLE001 — fall back if API errors
            logger.warning("Gemini embedding with %s failed: %s", model_id, exc)
    return _light_embed_texts(texts)


def _resolve_fastembed_model_name() -> str:
    configured = (get_settings().embedding_model or "").strip()
    if not configured or configured == "all-MiniLM-L6-v2":
        return DEFAULT_FASTEMBED_MODEL
    return configured


def _get_fastembed_model():
    global _model, _model_logged
    if _model is None:
        with _model_lock:
            if _model is None:
                from fastembed import TextEmbedding

                model_name = _resolve_fastembed_model_name()
                cache_dir = os.getenv("FASTEMBED_CACHE_PATH") or None
                _model = TextEmbedding(model_name=model_name, threads=1, cache_dir=cache_dir)
                if not _model_logged:
                    _model_logged = True
                    record_memory_stage("model_load", f"fastembed:{model_name}")
    return _model


def _resolve_backend() -> str:
    settings = get_settings()
    backend = (settings.embedding_backend or "fastembed").strip().lower()
    legacy = (settings.embedding_provider or "").strip().lower()
    if legacy in {"gemini", "light"} and backend == "fastembed":
        return legacy
    return backend


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Compute normalized dense embeddings in small batches using EMBEDDING_BACKEND."""
    global _model_logged
    if not texts:
        return []
    settings = get_settings()
    backend = _resolve_backend()
    batch_size = max(1, int(settings.embedding_batch_size))

    if backend == "light":
        out = _light_embed_texts(texts)
        if not _model_logged:
            _model_logged = True
            record_memory_stage("model_load", "light")
        return out
    if backend == "gemini":
        key = settings.gemini_api_key.strip()
        out = _gemini_embed_texts(texts, key) if key else _light_embed_texts(texts)
        if not _model_logged:
            _model_logged = True
            record_memory_stage("model_load", "gemini")
        return out
    if backend in {"fastembed", "onnx", "local"}:
        model = _get_fastembed_model()
        results: list[list[float]] = []
        for start in range(0, len(texts), batch_size):
            batch = texts[start : start + batch_size]
            for vec in model.embed(batch, batch_size=batch_size):
                results.append(_normalize(vec.tolist()))
        if len(texts) > batch_size:
            gc.collect()
        return results

    raise ValueError(f"Unsupported EMBEDDING_BACKEND: '{backend}'")


def embed_query(query: str) -> list[float]:
    """Compute normalized dense embedding for a single search query."""
    return embed_texts([query])[0]
