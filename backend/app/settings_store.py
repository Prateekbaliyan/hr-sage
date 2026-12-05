"""Runtime settings helper reading AppSetting rows with .env defaults."""

from sqlalchemy.orm import Session
from app.config import get_settings
from app.models import AppSetting


def get_runtime_settings(db: Session) -> dict:
    """Return merged dictionary of runtime settings from SQLite + .env defaults."""
    env = get_settings()
    defaults = {
        "sufficiency_threshold": env.sufficiency_threshold,
        "max_investigation_rounds": env.max_investigation_rounds,
        "trusted_domains": env.trusted_domain_list,
        "llm_provider": env.llm_provider,
        "ocr_min_chars_per_page": env.ocr_min_chars_per_page,
        "ocr_dpi": env.ocr_dpi,
        "ocr_language": env.ocr_language,
        "ocr_low_confidence_threshold": env.ocr_low_confidence_threshold,
    }
    rows = db.query(AppSetting).all()
    for row in rows:
        if isinstance(row.value_json, dict) and "value" in row.value_json:
            defaults[row.key] = row.value_json["value"]
    return defaults
