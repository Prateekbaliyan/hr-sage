"""Seed or reset demo users, sample HR policy docs, and Chroma/BM25 indexes.

Designed for ephemeral-disk environments (e.g. Render Free restarts) where the
local SQLite database, uploads, sample docs, and vector/BM25 indexes are wiped
when a container restarts. Supports idempotent seeding by default or `--reset`
for a clean wipe-and-rebuild.
"""

import argparse
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "scripts"))

from generate_sample_docs import generate_all  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import Base, SessionLocal, engine  # noqa: E402
from app.ingestion.pipeline import index_unindexed_versions  # noqa: E402
from app.memory import get_rss_mb  # noqa: E402
from app.models import DocumentVersion, User  # noqa: E402
from app.retrieval.bm25_store import reset_bm25_store  # noqa: E402
from app.retrieval.vector_store import reset_vector_store  # noqa: E402
from app.seed import seed_database  # noqa: E402


def seed_or_reset(reset: bool = False, skip_index: bool = False) -> dict:
    """Recreate demo users, sample docs, and search indexes after a restart."""
    settings = get_settings()

    if reset:
        db_file = settings.data_dir / "hr_sage.db"
        if db_file.exists():
            engine.dispose()
            db_file.unlink()

        reset_bm25_store()
        reset_vector_store()

        uploads_dir = settings.data_dir / "uploads"
        if uploads_dir.exists():
            shutil.rmtree(uploads_dir)
        uploads_dir.mkdir(parents=True, exist_ok=True)

    generate_all()

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
        indexed = 0 if skip_index else index_unindexed_versions(db)
        users_count = db.query(User).count()
        versions_count = db.query(DocumentVersion).count()
        summary = {
            "reset": reset,
            "users_total": users_count,
            "document_versions_total": versions_count,
            "newly_indexed_versions": indexed,
            "rss_mb": get_rss_mb(),
        }
        print(
            f"Seed/reset complete (reset={reset}): "
            f"users={users_count}, versions={versions_count}, "
            f"newly_indexed={indexed}, rss_mb={summary['rss_mb']}"
        )
        return summary
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Recreate demo users, sample docs, and search indexes after restart."
    )
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Wipe existing DB, Chroma, BM25, and uploads before rebuilding.",
    )
    parser.add_argument(
        "--no-index",
        action="store_true",
        help="Seed users and sample doc metadata only; defer indexing until first query.",
    )
    args = parser.parse_args()
    seed_or_reset(reset=args.reset, skip_index=args.no_index)


if __name__ == "__main__":
    main()
