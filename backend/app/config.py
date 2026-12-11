"""Application configuration loaded from .env and project-relative paths."""

from pathlib import Path
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


def get_project_root() -> Path:
    """Return the repository root directory (HR-sage/)."""
    return Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Typed environment configuration for HR SAGE."""

    app_env: str = "development"
    secret_key: str = "hr-sage-local-dev-secret-key-2026"
    access_token_expire_minutes: int = 480

    database_url: str = "sqlite:///./data/hr_sage.db"

    llm_provider: str = "groq"
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.0-flash"

    tavily_api_key: str = ""
    trusted_domains: str = (
        "labour.gov.in,epfindia.gov.in,incometaxindia.gov.in,esic.gov.in,india.gov.in"
    )

    embedding_backend: str = "fastembed"
    embedding_provider: str = ""
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    embedding_batch_size: int = 16
    sufficiency_threshold: float = 0.65
    max_investigation_rounds: int = 2

    ocr_min_chars_per_page: int = 50
    ocr_dpi: int = 200
    ocr_language: str = "eng"
    ocr_low_confidence_threshold: float = 70.0

    max_upload_mb: int = 15
    max_pdf_pages: int = 40

    model_config = SettingsConfigDict(
        env_file=str(get_project_root() / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def resolved_database_url(self) -> str:
        """Resolve relative SQLite paths against the repository root."""
        if self.database_url.startswith("sqlite:///./"):
            rel_path = self.database_url.replace("sqlite:///./", "", 1)
            abs_path = (get_project_root() / rel_path).resolve()
            abs_path.parent.mkdir(parents=True, exist_ok=True)
            return f"sqlite:///{abs_path.as_posix()}"
        return self.database_url

    @property
    def data_dir(self) -> Path:
        """Return and ensure the data directory exists."""
        path = get_project_root() / "data"
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def uploads_dir(self) -> Path:
        """Return and ensure the document uploads directory exists."""
        path = self.data_dir / "uploads"
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def sample_docs_dir(self) -> Path:
        """Return and ensure the generated sample documents directory exists."""
        path = self.data_dir / "sample_docs"
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def trusted_domain_list(self) -> list[str]:
        """Return parsed list of allowlisted external domains."""
        return [d.strip().lower() for d in self.trusted_domains.split(",") if d.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
