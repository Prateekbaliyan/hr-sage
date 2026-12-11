"""Process RSS memory telemetry helpers for deployment diagnostics."""

from datetime import datetime, timezone
import logging
import os

logger = logging.getLogger("hr_sage.memory")

_MEMORY_STAGES: list[dict] = []


def get_rss_mb() -> float:
    """Return current process resident set size (RSS) in megabytes."""
    try:
        import psutil

        rss_bytes = psutil.Process(os.getpid()).memory_info().rss
        return round(rss_bytes / (1024 * 1024), 2)
    except Exception:  # noqa: BLE001 — fallback to Linux /proc when psutil is absent
        try:
            with open("/proc/self/statm", encoding="utf-8") as fh:
                pages = int(fh.read().split()[1])
            page_size = os.sysconf("SC_PAGE_SIZE")
            return round((pages * page_size) / (1024 * 1024), 2)
        except Exception:  # noqa: BLE001
            return -1.0


def record_memory_stage(stage: str, detail: str | None = None) -> dict:
    """Log and store process RSS memory for a lifecycle stage."""
    rss_mb = get_rss_mb()
    entry = {
        "stage": stage,
        "rss_mb": rss_mb,
        "detail": detail,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    _MEMORY_STAGES.append(entry)
    if len(_MEMORY_STAGES) > 100:
        del _MEMORY_STAGES[:-100]
    suffix = f" ({detail})" if detail else ""
    logger.info("[RSS] stage=%s rss_mb=%.2f%s", stage, rss_mb, suffix)
    return entry


def get_memory_report() -> dict:
    """Return current RSS, observed peak RSS, lazy-load flags, and recent stage checkpoints."""
    from app.ingestion.ocr import is_ocr_engine_loaded
    from app.retrieval.embeddings import is_embedding_model_loaded

    current = get_rss_mb()
    recorded = [s["rss_mb"] for s in _MEMORY_STAGES if s["rss_mb"] >= 0]
    peak = max([current, *recorded]) if current >= 0 else (max(recorded) if recorded else -1.0)
    return {
        "pid": os.getpid(),
        "current_rss_mb": current,
        "peak_rss_mb": round(peak, 2),
        "lazy_state": {
            "embedding_model_loaded": is_embedding_model_loaded(),
            "ocr_engine_loaded": is_ocr_engine_loaded(),
        },
        "stages": list(_MEMORY_STAGES),
    }
