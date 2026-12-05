# Design & Engineering Decisions (`docs/DECISIONS.md`)

This log records every explicit assumption or engineering choice made during the development of **HR SAGE** (Rule 5).

## Phase 1 Decisions
1. **Password Hashing (`bcrypt` directly instead of `passlib`)**: On Python 3.14, `passlib` relies on legacy stdlib behavior (`crypt`) removed in Python 3.13+ and triggers compatibility issues with modern `bcrypt`. Using `bcrypt` directly in `backend/app/auth.py` is simpler, faster, and easy to explain.
2. **SQLite Schema Upfront**: All core tables (`users`, `documents`, `document_versions`, `conversations`, `messages`, `tickets`, `action_requests`, `audit_logs`, `query_logs`, `app_settings`) are defined in `backend/app/models.py` from Phase 1 so subsequent phases build without breaking migrations.
3. **Synthetic Document Formats**: `scripts/generate_sample_docs.py` generates both PDF (`fpdf2`) and DOCX (`python-docx`) versions of the core Kestrel Systems Pvt. Ltd. policies, and uses PyMuPDF + Pillow to synthesize the scanned PDF, mixed PDF (digital page 1 + scanned page 2), notice board JPG, and degraded poor-quality scan PDF.
4. **Access Control Levels**: `Document.access_level` supports `all`, `full_time`, `intern`, `hr_only`, and `admin_only`, enforced server-side in `backend/app/auth.py` (`allowed_access_levels_for_user`) before any document or passage is returned.
5. **UI Fonts & Theme**: Self-hosted `@fontsource/newsreader`, `@fontsource/ibm-plex-sans`, and `@fontsource/ibm-plex-mono` are bundled locally in `frontend/` (no external CDN calls) with the warm paper-ledger palette (`#F5F1E8`, `#FBF8F2`, `#1F5C4D`, `#C2553B`, `#E3B54A`, `#35557A`) and optional Night Desk dark theme.

## Phase 2 Decisions
6. **OCR Wrapper (`backend/app/ingestion/ocr.py`)**: Uses `pytesseract` when the `tesseract` binary is present on `PATH`, and automatically falls back to `rapidocr` (ONNXRuntime) when Tesseract is absent (such as on a plain Windows laptop). Supports both RapidOCR v2/v3 `.txts`/`.scores` objects and tuple outputs.
7. **BM25 Persistence (`backend/app/retrieval/bm25_store.py`)**: Chunks and metadata are stored in `data/bm25/chunks.json` and scored with `rank_bm25.BM25Okapi` after applying RBAC/domain/status filtering, keeping keyword search synchronized with Chroma (`data/chroma/`).
8. **Active Version Preference**: In `hybrid_search`, active policy versions receive a 1.15x RRF multiplier over superseded versions when `include_superseded=True`, while default queries filter to `status == "active"`.

## Phase 3 Decisions
9. **LLM Client Wrapper (`backend/app/llm/client.py`)**: Uses `httpx` directly against Groq (`llama-3.3-70b-versatile`) and Google Gemini JSON endpoints with Pydantic schema validation, plus a deterministic offline fallback when no API key is configured so tests and local verification work deterministically.
10. **Cross-Domain First-Pass Retrieval (`backend/app/agents/retrieval_agent.py`)**: Round 1 searches across all accessible domains (`domain=None`) so cross-policy contradictions (such as WFH rules split between `Leave and Attendance Policy` and `Company Procedures`) are surfaced immediately during verification.
11. **Low-Confidence OCR Gate (`backend/app/agents/verification_agent.py`)**: If the primary supporting passage comes from an OCR scan below `ocr_low_confidence_threshold` (default 70%), `sufficiency_score` is capped at 0.42 and the Agent Manager routes to `ESCALATE` rather than answering confidently.
12. **Allowlisted Web Search (`backend/app/tools/web_search.py`)**: Uses `ddgs` (or optional Tavily) and verifies every result URL hostname against `trusted_domains` (`is_domain_allowed`).

## Phase 4 Decisions
13. **HRIS Interface (`backend/app/tools/hr_actions.py`)**: Actions (`leave_request`, `hr_ticket`, `onboarding_checklist`) route through `HRISProvider` (`MockHRISProvider`), strictly gated behind `POST /api/actions/{id}/confirm` and audited in `AuditLog`.
14. **Policy Change Intelligence (`backend/app/ingestion/diff.py`)**: Aligns sections by normalized `Section X.Y` key across the previous `DocumentVersion` (resolved by primary key `v.id < new_version.id`) and cross-checks active policies for conflicting weekly limits.
15. **Anonymized FAQ Insights (`backend/app/routers/insights.py`)**: Clusters `QueryLog` entries (stored without `user_id`) by topic domain + top keywords and combines low-sufficiency topics with HR-flagged tickets into `suggested_policy_gaps`.

## Phase 5 Decisions
16. **Local Embedding Cache Priority (`backend/app/retrieval/embeddings.py`)**: Attempts `SentenceTransformer(..., local_files_only=True)` before falling back to HuggingFace Hub so local indexing and demo resets avoid network retry delays when offline.
17. **Evaluation Rollback Isolation (`backend/app/eval/runner.py`)**: Rolls back synthetic escalation tickets created during `eval/test_cases.json` evaluation runs so Admin evaluation checks do not pollute the live HR Escalation Inbox.
18. **Docker Packaging (`backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml`)**: Backend installs `tesseract-ocr` (`eng` + `hin`), generates sample docs on startup, and serves FastAPI; Frontend builds static assets and serves via Nginx with `proxy_buffering off` for live SSE streaming.
