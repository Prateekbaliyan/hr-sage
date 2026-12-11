"""Cleanly reset SQLite DB, Chroma/BM25 indexes, and uploads, then re-seed & re-index."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from seed_and_index import seed_or_reset  # noqa: E402


def reset_demo() -> None:
    """Wipe local demo state and rebuild a clean seeded workspace."""
    seed_or_reset(reset=True, skip_index=False)


if __name__ == "__main__":
    reset_demo()
