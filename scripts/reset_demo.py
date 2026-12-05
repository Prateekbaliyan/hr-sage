"""Cleanly reset SQLite DB, Chroma/BM25 indexes, and uploads, then re-seed & re-index."""

import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "scripts"))

from generate_sample_docs import generate_all
from app.config import get_settings
from app.database import Base, SessionLocal, engine
from app.ingestion.pipeline import index_unindexed_versions
from app.retrieval.bm25_store import reset_bm25_store
from app.retrieval.vector_store import reset_vector_store
from app.seed import seed_database


def reset_demo() -> None:
    """Wipe local demo state and rebuild a clean seeded workspace."""
    settings = get_settings()

    db_file = settings.data_dir / "hr_sage.db"
    if db_file.exists():
        engine.dispose()
        db_file.unlink()

    reset_bm25_store()
    reset_vector_store()

    for sub in ("uploads",):
        target = settings.data_dir / sub
        if target.exists():
            shutil.rmtree(target)
        target.mkdir(parents=True, exist_ok=True)

    generate_all()

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
        indexed = index_unindexed_versions(db)
        print(f"Demo workspace reset complete. Indexed {indexed} seeded policy versions.")
    finally:
        db.close()


if __name__ == "__main__":
    reset_demo()
