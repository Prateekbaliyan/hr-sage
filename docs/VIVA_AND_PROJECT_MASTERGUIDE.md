# HR SAGE — 0-to-Advance Master Project & Viva Guide

> **Purpose:** One complete reference covering every layer of **HR SAGE** from zero-level overview to deep technical internals, formulas, database schema, API routes, frontend architecture, cloud memory optimization, live demo walkthrough, and 35+ viva questions (with crisp answers).

---

## 0. The Big Picture (30-Second Viva Pitch)

**HR SAGE (Enterprise HR Copilot – Agentic RAG Assistant)** is built for a synthetic company (**Kestrel Systems Pvt. Ltd.**).

- **Problem with normal HR chatbots:** Standard PDF chatbots just run semantic search and let an LLM guess. If a policy clause is missing, scanned as an image, superseded (`v1` vs `v2`), contradictory across two files, or dependent on role/location (`intern` vs `full_time`), a normal chatbot hallucinates confident wrong answers or takes unverified actions.
- **HR SAGE's core idea:** **Trust-first verification before answering or acting.** Every query passes through a conditional multi-agent workflow (`LangGraph`) that checks **evidence sufficiency, active version priority, OCR confidence, and cross-document conflicts**, and decides whether to **Answer with Citations**, **Ask Clarification**, **Investigate (loop up to 2 rounds)**, **Search Allowlisted Government Portals**, **Prepare a Confirmation-Gated HR Action**, or **Escalate to HR**.
- **Important limitation (always state honestly in viva):** HR SAGE supports HR decisions using synthetic demonstration data and `MockHRISProvider`; it does not replace HR approval or legal interpretation.

---

## 1. Complete Repository & File Map

```text
HR-sage/
├── backend/
│   ├── Dockerfile                   # Single-worker Docker build + Tesseract + build-time seed_and_index
│   ├── requirements.txt             # FastAPI, LangGraph, ChromaDB, fastembed, rank_bm25, PyMuPDF, pytesseract
│   └── app/
│       ├── main.py                  # FastAPI lifespan (schema + metadata seed only), CORS, /api/health
│       ├── config.py                # Pydantic Settings (.env defaults: OCR_DPI=200, EMBEDDING_BACKEND=fastembed)
│       ├── database.py              # SQLAlchemy engine & SessionLocal (SQLite)
│       ├── models.py                # 9 SQLAlchemy tables (User, Document, DocumentVersion, ...)
│       ├── schemas.py               # Pydantic v2 request/response schemas
│       ├── auth.py                  # bcrypt password hashing, PyJWT HS256, RBAC guards & document access tiers
│       ├── audit.py                 # PII-scrubbed AuditLog writer
│       ├── memory.py                # Process RSS telemetry helper (startup, model_load, indexing, ocr_upload)
│       ├── seed.py                  # Synthetic demo accounts, employees.json, document catalog
│       ├── settings_store.py        # SQLite AppSetting merged with .env defaults
│       ├── agents/
│       │   ├── state.py             # AgentState TypedDict, Pydantic agent outputs, trace helper
│       │   ├── graph.py             # LangGraph StateGraph (Query -> Retrieve -> Verify -> Investigate/Web/Act)
│       │   ├── query_agent.py       # Intent, domain, entity extraction & missing-context detection
│       │   ├── retrieval_agent.py   # Calls hybrid_search with server-side RBAC
│       │   ├── verification_agent.py# Sufficiency, groundedness, OCR trust cap, WFH conflict check
│       │   └── action_response_agent.py # Grounded prose + Evidence Passport citations + Ticket / Action draft
│       ├── ingestion/
│       │   ├── ocr.py               # Pillow preprocessing + Tesseract default + lazy RapidOCR fallback
│       │   ├── parser.py            # Page-by-page PDF (PyMuPDF), DOCX, PNG/JPG extraction + image cleanup
│       │   ├── chunker.py           # Regex section splitting ("Section X.Y") + 850-char overlapping chunks
│       │   ├── diff.py              # Section-level Policy Change Intelligence + cross-doc conflict scan
│       │   └── pipeline.py          # parse -> chunk -> embed -> Chroma & BM25 + incremental commits
│       ├── retrieval/
│       │   ├── embeddings.py        # fastembed ONNX (BAAI/bge-small-en-v1.5) / gemini / light (384-d)
│       │   ├── vector_store.py      # ChromaDB PersistentClient (cosine space, server-side metadata filter)
│       │   ├── bm25_store.py        # BM25Okapi keyword index over JSON chunk store
│       │   └── hybrid.py            # Reciprocal Rank Fusion (rrf_k=60) + 1.15x active version preference
│       ├── tools/
│       │   ├── hr_actions.py        # Abstract HRISProvider + MockHRISProvider (KSL-LV/TK/OB IDs)
│       │   └── web_search.py        # Allowlist-enforced DuckDuckGo (ddgs) / optional Tavily search
│       ├── eval/runner.py           # Executes eval/test_cases.json & computes 5 Section-12 metrics + CSV
│       ├── llm/client.py            # Provider-agnostic JSON-mode wrapper (Groq / Gemini) with retry
│       └── routers/                 # 8 API routers: auth, chat, documents, actions, tickets, insights, debug, admin
├── frontend/
│   ├── vercel.json                  # SPA rewrite rule (/(.*) -> /index.html)
│   ├── vite.config.ts               # Vite manualChunks bundle splitting
│   └── src/
│       ├── api/client.ts            # Typed fetch + SSE stream reader + token storage
│       ├── config/demoSteps.ts      # Scripted 10-step Viva Presenter sequence
│       ├── context/                 # AuthContext (JWT session) & UiContext (theme, demo, screenshot, rail)
│       ├── styles/                  # tokens.css (Paper & Night Desk), motion.ts (Spring physics)
│       ├── components/              # LayoutShell, CommandPalette, TraceTimeline, EvidenceDrawer,
│       │                            # ActionDraftCard, OcrPreviewModal, DiffViewer, CaseFileExportModal, ...
│       └── pages/                   # Login, Home, ChatDesk, MyRequests, PolicyLibrary, RetrievalDebug,
│                                    # EscalationInbox, FaqInsights, DocumentsManage, RolePages, AdminSettings,
│                                    # AdminEval, AboutPage
├── eval/test_cases.json             # 26 structured test cases across 6 categories
├── scripts/
│   ├── generate_sample_docs.py      # Generates PDF, DOCX, scanned PDF, mixed PDF, poor scan, JPG notice
│   ├── seed_and_index.py            # Ephemeral-disk recovery script (--reset / --no-index)
│   ├── reset_demo.py                # Delegates to seed_and_index(reset=True)
│   └── measure_memory.py            # Benchmarks startup, model_load, indexing, ocr_upload RSS
├── tests/                           # 11 pytest integration suites covering Phases 1–5
└── docs/                            # ARCHITECTURE.md, UI_NOTES.md, PROJECT_REPORT.md, SCREENSHOT_CHECKLIST.md
```

---

## 2. Database Schema & Data Privacy (`backend/app/models.py`)

HR SAGE uses **SQLite** via SQLAlchemy (`models.py`) with 9 tables plus `data/employees.json`:

1. **`users`**: `id`, `email` (unique), `hashed_password` (bcrypt), `full_name`, `role` (`employee` | `hr` | `admin`), `employee_id`, `employment_type` (`full_time` | `intern`), `location`, `job_title`, `is_active`, `created_at`.
2. **`documents`**: Logical policy header (`id`, `title`, `domain`, `access_level` = `all` | `full_time` | `intern` | `hr_only` | `admin_only`).
3. **`document_versions`**: Specific uploaded file (`version_label`, `file_path`, `file_type`, `effective_date`, `status` = `active` | `superseded`, `has_ocr`, `avg_ocr_confidence`, `ocr_pages_json`, `diff_summary_json`, `is_indexed`, `uploaded_by`).
4. **`conversations`**: Thread container (`user_id`, `title`, `context_override_json` for editable role/location chips).
5. **`messages`**: Individual turn (`sender` = `user` | `assistant`, `content`, `decision`, `citations_json`, `trace_json`, `clarify_options_json`, `action_draft_id`).
6. **`tickets`**: Escalated questions (`user_id`, `source_message_id`, `subject`, `question`, `status` = `open` | `answered`, `evidence_json`, `trace_json`, `hr_reply`, `replied_by`, `flagged_policy_gap`).
7. **`action_requests`**: Prepared HR actions (`user_id`, `conversation_id`, `action_type` = `leave_request` | `hr_ticket` | `onboarding_checklist`, `payload_json`, `status` = `draft` | `submitted` | `cancelled`, `external_ref_id`, `confirmed_at`).
8. **`audit_logs`**: Operational trail (`actor_user_id`, `action`, `target_type`, `target_id`, `details_json`, `created_at`). `backend/app/audit.py` scrubs `_REDACTED_KEYS` (`password`, `hashed_password`, `email`, `phone`, `address`, `pan`, `aadhaar`) -> `[REDACTED]`.
9. **`query_logs`**: **Anonymized** analytics for HR FAQ Insights — stored deliberately **without `user_id`** (`topic_domain`, `normalized_question`, `raw_question`, `decision`, `sufficiency_score`, `escalated`, `cluster_label`).
10. **`app_settings`**: Key-value JSON configuration overrides (`sufficiency_threshold`, `max_investigation_rounds`, `trusted_domains`, `llm_provider`, `ocr_min_chars_per_page`, `ocr_dpi`, `ocr_language`, `ocr_low_confidence_threshold`).

---

## 3. Ingestion, OCR & Hybrid RAG Internals

### A. Document Parsing & Per-Page Selective OCR (`parser.py`, `ocr.py`)
1. Supported formats: `.pdf`, `.docx`, `.png`, `.jpg`, `.jpeg` (upload guards: `MAX_UPLOAD_MB = 15`, `MAX_PDF_PAGES = 40`).
2. **PDF page-by-page pipeline (`_parse_pdf`):**
   - Loads one page at a time (`doc.load_page(idx)`) and extracts native text (`page.get_text("text")`).
   - If `len(native_text) >= ocr_min_chars_per_page` (default `50`), keeps native text (`ocr=False`)—no wasted OCR!
   - Otherwise, renders only that page at `ocr_dpi` (default `200`, configurable), converts to PIL RGB, immediately frees `pix`, runs `preprocess_for_ocr()` (grayscale + `ImageOps.autocontrast` + `Contrast(1.35)`), executes OCR, and frees the image + runs `gc.collect()` in a `finally` block.
3. **Engine fallback:** Runs `pytesseract` (`tesseract-ocr`) first using `image_to_data` for word-level confidence averaging and `image_to_string` for text layout. If `tesseract` is absent or raises an error, lazily initializes `RapidOCR` (thread-safe lock) as automatic fallback.

### B. Section-Aware Chunking (`chunker.py`)
- Uses `SECTION_RE` (`Section X.Y - Title`) to split each page cleanly into named section blocks (preserving a `"Header / Overview"` preamble if `> 40` chars, or `"General"` if unheaded).
- Long sections split into overlapping character windows (`max_chars=850`, `overlap=120`) on word boundaries.
- Each `PolicyChunk` stores rich metadata: `chunk_id`, `document_id`, `version_id`, `document_title`, `domain`, `section`, `page`, `version`, `effective_date`, `status`, `access_level`, `ocr`, `ocr_confidence`, `ocr_engine`.

### C. Embeddings (`embeddings.py`)
- Selectable via env var `EMBEDDING_BACKEND` (`fastembed` default, plus `gemini` and `light`):
  - **`fastembed` (default):** Runs quantized ONNX `BAAI/bge-small-en-v1.5` (`threads=1`, cached at `FASTEMBED_CACHE_PATH`), producing 384-dimensional unit-normalized vectors in batches of `EMBEDDING_BATCH_SIZE=16` **without PyTorch**.
  - **`gemini`:** Calls Gemini Embeddings REST API (`outputDimensionality=384`) with zero local model RAM.
  - **`light`:** Deterministic 384-d CRC32 word + trigram feature-hashing vector (`< 1 MB` RAM fallback).

### D. Hybrid Search & Reciprocal Rank Fusion (`hybrid.py`, `vector_store.py`, `bm25_store.py`)
1. Server computes `allowed_access_levels_for_user(user)` (`auth.py`). Both **ChromaDB** (`where={"access_level": {"$in": allowed}}`) and **BM25Okapi** filter documents *before* ranking—so unauthorized chunks can never leak.
2. Fetches `candidate_k = max(top_k * 2, 12)` from both BM25 and Chroma cosine similarity (`similarity = 1.0 - cosine_distance`).
3. Merges ranks via **Reciprocal Rank Fusion (RRF)**:
   $$\text{RRF}(d) = \sum_{r \in \{\text{vector}, \text{bm25}\}} \frac{1}{60 + \text{rank}_r(d)}$$
4. Active versions receive a **`1.15×`** multiplier (`item["rrf_score"] *= 1.15`) so current policies (`v2`) outrank superseded policies (`v1`) unless superseded is explicitly needed.

---

## 4. Multi-Agent LangGraph Pipeline (`backend/app/agents/`)

Orchestrated by a compiled `StateGraph` in `graph.py`:

### Workflow Nodes & Routing
1. **Employee Desk (Input):** Captures user context (`role`, `employment_type`, `location`, `job_title`), merging any editable context chips (`conversation.context_override_json`).
2. **Query Agent (`query_agent.py`):** Classifies intent (`policy_question`, `statutory_question`, `action_request`), domain (`leave_attendance`, `benefits_reimbursement`, `onboarding`, `company_procedures`), extracts entities (`leave_type`, `dates`), and checks if `employment_type` or `location` is missing on eligibility queries.
   - **Conditional Edge (`_route_after_query`):** If `missing_context` is non-empty -> jumps straight to `Action / Response Agent` (`CLARIFY` with quick-reply chips); otherwise -> `Retrieval Agent`.
3. **Retrieval Agent (`retrieval_agent.py`):** Runs `hybrid_search` (also checking `include_superseded=True` when the question explicitly asks about `old`, `v1`, `previous`, or `compared to`).
4. **Verification Agent (`verification_agent.py`):** Computes deterministic safety scores (optionally blended with LLM JSON verification when LLM is configured):
   - **Sufficiency formula:**
     $$\text{raw\_sufficiency} = \min\big(1.0,\; 0.45 \cdot \max(\text{vec}) + 0.45 \cdot \text{keyword\_overlap} + \text{bm25\_bonus}\big)$$
     where `bm25_bonus` is `0.15` if `max_bm25 > 1.5`, `0.07` if `max_bm25 > 0`, else `0.0`.
   - **Deterministic Hallucination Guards:**
     - **Partial-keyword trap:** Caps sufficiency at `0.54` if non-action query keywords are missing (`<= 5`-char core terms missing under `0.85` overlap, or overall `overlap_ratio < 0.65`) — stops false answers on unanswerable topics like *"pet bereavement"*, *"daycare"*, or *"international MBA"*.
     - **Statutory deferral guard:** Caps sufficiency at `0.48` if the lead passage defers to `"determined by official government rules"` or `"governed by applicable indian labour legislation"` so `WEB_SEARCH` triggers cleanly.
     - **OCR trust penalty:** If the top active chunk is OCR-scanned with `confidence < ocr_low_confidence_threshold` (`70%`), caps sufficiency at `0.42` (`low_ocr_only=True`) and forces `ESCALATE`.
     - **Conflict check:** Detects active contradictions (e.g., WFH allowed 2 days/week in *Leave Policy v2* vs 3 days/week in *Company Procedures v1*) and forces `ESCALATE`.
   - **Decision Edge (`_route_after_verification`):**
     - `has_conflict` or `low_ocr_only` -> `ESCALATE`
     - `suff < threshold` (`0.65`) & `investigation_round < max_investigation_rounds` (`2`) -> `INVESTIGATE` (reformulates query and loops back to `Retrieval Agent`)
     - `suff < threshold` & `intent == "statutory_question"` -> `WEB_SEARCH` (`search_trusted_web`, filtered strictly by `is_domain_allowed` against `.gov.in` domains)
     - Otherwise below threshold -> `ESCALATE`
     - `suff >= threshold` & `intent == "action_request"` -> `PREPARE_ACTION`
     - `suff >= threshold` -> `ANSWER`
5. **Action / Response Agent (`action_response_agent.py`):** Produces the grounded answer with `Evidence Passport` citations (`highlighted_sentence`, `source_type`, `ocr`, `ocr_confidence`), persists `Ticket` (on `ESCALATE`) or `ActionRequest` draft (on `PREPARE_ACTION`), and logs anonymized `QueryLog`.

### SSE Streaming (`routers/chat.py`)
`POST /api/chat/conversations/{conv_id}/stream` yields `: connected\n\n` immediately to prevent proxy pre-header timeouts, streams each `trace_step` JSON event as each LangGraph node finishes, and closes with a `complete` event containing the saved `Message`, `action_draft`, and `escalated_ticket_id`.

---

## 5. Complete API Contract Reference

| Router | Endpoints | Role / Purpose |
|---|---|---|
| **Auth** (`/api/auth`) | `GET /demo-accounts`, `POST /login`, `GET /me` | Demo chips, JWT login, current profile |
| **Chat** (`/api/chat`) | `GET /conversations`, `POST /conversations`, `GET /conversations/{id}`, `PATCH /conversations/{id}/context`, `POST /conversations/{id}/stream`, `GET /messages/{id}/trace` | Threads, editable context chips, live SSE agent stream, trace export |
| **Documents** (`/api/documents`) | `GET ""`, `GET /{id}/versions`, `POST /upload`, `GET /versions/{id}/download`, `GET /versions/{id}/diff`, `GET /versions/{id}/ocr-preview`, `POST /versions/{id}/rerun-ocr`, `PATCH /versions/{id}`, `POST /versions/{id}/reindex`, `POST /index-pending` | RBAC library, upload (`MAX_UPLOAD_MB=15`, `MAX_PDF_PAGES=40`), redline diff, OCR viewer & re-run, re-indexing |
| **Actions** (`/api/actions`) | `GET /my`, `POST /draft`, `PATCH /{id}`, `POST /{id}/confirm`, `POST /{id}/cancel` | Editable drafts + confirmation gate calling `MockHRISProvider` |
| **Tickets** (`/api/tickets`) | `GET /my`, `POST /escalate`, `GET /inbox`, `POST /{id}/reply`, `POST /{id}/flag-gap` | Employee tickets, manual escalate, HR Kanban triage |
| **Insights** (`/api/insights`) | `GET /summary` | Topic breakdown, repeated clusters, policy gaps (HR/Admin) |
| **Debug** (`/api/debug`) | `POST /retrieve` | Raw RRF / Vector / BM25 inspection filtered by RBAC |
| **Admin** (`/api/admin`) | `GET /memory`, `GET/POST /users`, `PATCH /users/{id}`, `GET /audit`, `GET/PUT /settings`, `POST /eval/run`, `GET /eval/export.csv` | Process RSS report, RBAC users, audit ledger, runtime settings, eval benchmark |

---

## 6. Frontend Design & Interaction Highlights (`frontend/src/`)

- **Visual Identity:** Editorial **Paper (`#F5F1E8`)** & **Night Desk (`#1B1D1F`)** themes with `Newsreader` headings, `IBM Plex Sans` body, `IBM Plex Mono` telemetry/badges, `Reenie Beanie` margin notes, rubber-stamp badges (`VERIFIED`, `CLARIFY`, `ESCALATED`, `EXTERNAL`, `OCR`), and zero AI cliché visuals (no purple gradients, glassmorphism, or emoji icons).
- **Motion & Accessibility:** Shared spring presets (`SPRING_SNAPPY`, `SPRING_SOFT`, `SPRING_HEAVY`, `SPRING_STAMP`) in `styles/motion.ts`, `useReducedMotion()` fallbacks, `aria-live="polite"`, `Escape`-key modal dismissal, `Ctrl/Cmd+K` Command Palette, keyboard shortcuts (`?`), and `React.lazy` + `vite.config.ts` `manualChunks` (`index` JS 271.54 kB / 86.01 kB gzip).
- **Signature Screens:**
  - **Login (`/login`):** Draggable `@dnd-kit/core` lanyard ID cards dropped onto a badge reader slot.
  - **Chat Desk (`/desk`):** Typewriter streaming with inline citation tags, cursor-hover Evidence Peek tooltips, slide-in `EvidenceDrawer`, interactive SVG agent pipeline + spring Sufficiency Dial (`TraceTimeline.tsx`), sticky-note prompts, **Hold-to-Sign** SVG signature confirmation (`ActionDraftCard.tsx`), and single-page PDF **Export Case File** (`CaseFileExportModal.tsx`).
  - **Demo / Presenter Mode & Screenshot Mode:** Topbar toggles for a 10-step scripted viva deck (`demoSteps.ts`) and clean report capture mode (`data-screenshot="true"`).
  - **HR & Admin Pages:** Expandable Policy Shelf (`PolicyLibraryPage.tsx`), 6-stage ingestion stepper (`DocumentsManagePage.tsx`), 3-pane OCR Inspector (`OcrPreviewModal.tsx`), synchronized Redline Diff (`DiffViewer.tsx`), Drag-and-Drop Escalation Kanban (`EscalationInboxPage.tsx`), `d3-force` FAQ Bubble Map (`FaqInsightsPage.tsx`), Split-flap Eval Runner (`AdminEvalPage.tsx`), Live-Tail Audit Log (`RolePages.tsx`), and Interactive Architecture Diagram (`AboutPage.tsx`).

---

## 7. Cloud Deployment & 512 MB Memory Engineering

Why did Render Free (512 MB RAM) originally crash (`502 Bad Gateway`) and how was it solved?

1. **Root Cause (Measured via `scripts/measure_memory.py`):** Loading `sentence-transformers` + PyTorch pushed `model_load` to **647.41 MB** and indexing + RapidOCR to **1000.07 MB Peak RSS**—nearly double Render's 512 MB cgroup cap. Also, running unindexed 10-doc OCR + HuggingFace weight download synchronously before `StreamingResponse` caused pre-header proxy timeouts.
2. **Fixes Applied (`backend/`):**
   - Replaced `sentence-transformers`/`torch` with quantized ONNX `fastembed` (`BAAI/bge-small-en-v1.5`, `threads=1`) behind `EMBEDDING_BACKEND` (`fastembed` | `gemini` | `light`).
   - Lazy-loaded both embedding model and OCR engine (`_rapidocr_lock`, `_model_lock`) so startup uses **141.29 MB – 167.97 MB** (`130.16 MB` observed on Render Linux).
   - Enforced `--workers 1`, `EMBEDDING_BATCH_SIZE=16`, `MALLOC_ARENA_MAX=2`, page-by-page PDF rasterization with immediate `pix`/`img` cleanup + `gc.collect()`, default `OCR_DPI=200`, `MAX_UPLOAD_MB=15`, and `MAX_PDF_PAGES=40`.
   - Pre-baked sample docs, SQLite/Chroma/BM25 indexes, and `FASTEMBED_CACHE_PATH` during Docker build (`RUN python scripts/seed_and_index.py`), reducing pre-indexed chat turn peak RSS to **335.25 MB** (and full cold benchmark to **483.64 MB** even with Windows RapidOCR fallback).
   - Provided `scripts/seed_and_index.py` (`--reset` / `--no-index`) for ephemeral-disk recovery.
3. **Vercel + Render Integration:** `frontend/vercel.json` handles React Router SPA refreshes (`/(.*) -> /index.html`), while `backend/app/main.py` configures `CORS_ORIGINS` env support so Vercel domains (`https://hr-sage-y52o.vercel.app`) stream SSE directly from FastAPI.

---

## 8. Verified Test & Evaluation Benchmarks

- **Backend Integration Suite (`.\.venv\Scripts\pytest.exe tests\ -v`):** **11 / 11 passed** across Phases 1–5 (Auth/RBAC, RapidOCR fallback, Mixed/Poor PDF OCR, Hybrid RBAC retrieval, Web allowlist, SSE agent scenarios, Action confirmation & audit, Policy diff & conflicts, HR inbox/insights/settings, Eval run & CSV export).
- **Evaluation Suite (`eval/test_cases.json` — 26 cases):**
  - Passed: **26 / 26 (`100%` pass rate)**
  - `citation_accuracy`: **`1.0`**, `correct_abstain_rate`: **`1.0`**, `hallucination_rate`: **`0.0`**, `clarification_rate`: **`1.0`**, `avg_latency_ms` (deterministic): **`90.6 ms`**.
- **Frontend Production Build (`npm run build --prefix frontend`):** Zero TypeScript errors (`tsc -b && vite build`), code-split bundles under 500 kB (`index` JS `271.54 kB` / `86.01 kB` gzip).

---

## 9. 10-Step Live Demo Script (What to Show Examiner)

Use the **Demo** toggle in the top bar (or run on Chat Desk as **Aarav Mehta** unless noted):

1. **Answerable Cited Policy:** *"How many days of annual paid leave do full-time employees get?"* -> Returns **`22 working days`** from *Leave and Attendance Policy (v2)* with `VERIFIED` stamp and Evidence Passport highlight.
2. **Smart Clarification:** Clear context chips to Unspecified and ask *"How many leave days am I eligible for?"* -> Shows staggered clarification chips; click one to stick as a margin note and get the tailored answer.
3. **Outdated Version Handling:** *"What was the annual leave entitlement in the old v1 policy compared to current v2?"* -> Prioritizes active `v2` (`22 days`) while referencing superseded `v1` (`18 days`).
4. **Conflicting Policies:** *"Can I work from home 3 days a week from Delhi without manager approval?"* -> Flags conflict (`v2` 2 days/week Pune & Bengaluru with approval vs `Company Procedures v1` 3 days/week all offices), abstains cleanly, and creates an HR ticket.
5. **Allowlisted Web Fallback:** *"What is the current statutory EPF employer contribution under EPFO rules?"* -> Branches to `WEB_SEARCH`, cites official `.gov.in` domain (`EXTERNAL SOURCE`), and reminds that company policy takes precedence.
6. **Scanned OCR Document:** *"What is the airport cab reimbursement cap?"* -> Cites scanned addendum with `SCANNED · OCR` confidence badge. *(Bonus: Ask about cafeteria lunch coupons to show `<70%` poor-scan safe escalation!)*
7. **Hold-to-Sign Leave Draft:** *"Apply for 2 days of annual leave starting 2026-04-20"* -> Renders editable Leave Request draft; press & hold **Hold to Sign** to stamp `SUBMITTED` (`KSL-LV-...`) and verify in **My Requests** + **Audit Log**.
8. **Autonomous Investigation + Escalation:** *"Does Kestrel Systems reimburse cryptocurrency hardware wallets?"* -> Shows loop-back `INVESTIGATE` arc on SVG trace map, abstains cleanly, and opens HR ticket.
9. **Switch to Meera Nair (HR):** Triage ticket on **Escalation Inbox**, inspect **FAQ Insights** D3 bubble map, and upload/compare policy revisions in **Policy Upload & Diff**.
10. **Switch to Rohan Kulkarni (Admin):** Show **Documents & OCR** (3-pane inspector), **Users & Roles** (Add User), **Audit Log**, **Settings** (live dial slider), and **Evaluation** (`Export CSV`).

---

## 10. Comprehensive Viva Question Bank (Beginner → Advanced → Examiner Traps)

### Level 1: Fundamentals & Problem Motivation (0 to Basic)
1. **What is HR SAGE in one sentence?**
   An enterprise Agentic RAG HR copilot that searches internal PDF, Word, and scanned policies, verifies evidence sufficiency, OCR trust, and conflicts before answering or preparing confirmation-gated HR actions.
2. **What is RAG and why not fine-tune an LLM on HR policies instead?**
   RAG (Retrieval-Augmented Generation) fetches relevant chunks at query time. Fine-tuning bakes static text into weights, cannot be updated instantly when `v2` replaces `v1`, struggles with strict RBAC (`hr_only` vs `intern`), and cannot return exact page citations.
3. **Why did you use both ChromaDB (dense vectors) and BM25 (sparse keywords)?**
   Semantic embeddings capture synonyms (*"cab fare"* vs *"taxi reimbursement"*), while BM25 matches exact policy numbers, abbreviations (*"EPF"*, *"POSH"*, *"v1"*), and identifiers (*"Rs. 15,000"*). Combining them with RRF beats either method alone.
4. **Why is LangGraph used instead of a single LLM prompt or linear chain?**
   Linear chains cannot loop backwards. LangGraph's `StateGraph` supports conditional branching (`CLARIFY` early exit, up to 2 `INVESTIGATE` retries, `WEB_SEARCH` branch, or `ESCALATE`).
5. **Why is there no public "Sign Up" page?**
   In enterprise HR systems, public self-signup would let anyone self-assign `hr` or `admin` roles and bypass RBAC. Only System Admins provision accounts via **Users & Roles** (`POST /api/admin/users`).

### Level 2: Retrieval, OCR & Ingestion Internals
6. **How does Reciprocal Rank Fusion (RRF) combine Chroma and BM25 scores?**
   Instead of normalizing incomparable raw cosine and BM25 scales, RRF sums `1 / (60 + rank)` across both lists and multiplies active documents by `1.15`, rewarding chunks ranked near the top by both retrievers.
7. **How does your OCR pipeline handle mixed PDFs (some pages digital, some scanned)?**
   `parser.py` inspects each page independently: if native text has `>= 50` chars (`ocr_min_chars_per_page`), it uses clean native text (`ocr=False`); only pages below 50 chars are rasterized and OCR'd, tracking per-page confidence.
8. **Why does HR SAGE include both Tesseract and RapidOCR?**
   Tesseract is a lightweight system binary installed in Docker (`~20–40 MB` transient RAM), while RapidOCR is a pure-Python ONNX fallback that loads lazily only if Tesseract is missing (e.g., on Windows setups without Tesseract on PATH).
9. **How do you prevent old (`superseded`) policy versions from overriding current rules?**
   When uploading a new version with `supersede_previous=True`, prior versions update to `status="superseded"` in SQLite, Chroma metadata, and BM25; `hybrid_search` excludes superseded chunks by default (`include_superseded=False`) and gives active chunks a `1.15x` RRF boost when historical comparison is requested.
10. **How does chunking preserve context?**
    `chunker.py` splits on section headings (`SECTION_RE`) first and breaks long sections into `850`-char windows with `120`-char overlap while attaching `document_title`, `section`, `page`, `version`, `effective_date`, and OCR flags to every chunk.

### Level 3: Verification, Agents & Safety Guardrails
11. **Walk through how Sufficiency Score is computed in `Verification Agent`.**
    `raw_sufficiency = min(1.0, 0.45 * max_vec + 0.45 * keyword_overlap + bm25_bonus)`, followed by deterministic safety caps (`<= 0.54` if core non-action keywords are missing, `<= 0.48` if lead chunk defers to government legislation, `<= 0.42` if top OCR confidence `< 70%`).
12. **What happens when OCR confidence is low (like `Old_Cafeteria_Subsidy_POOR_SCAN.pdf`)?**
    Because `ocr_confidence < 70%`, Verification sets `low_ocr_only=True`, caps sufficiency at `0.42`, refuses to hallucinate an answer, and routes directly to `ESCALATE` with a prominent low-confidence warning.
13. **How do you guarantee web search never pulls unverified blogs or random websites?**
    `web_search.py` scopes queries with `site:` operators and then strictly post-filters every returned URL host using `is_domain_allowed(url, allowlist)` against configured domains (`.gov.in` portals), checking exact host or subdomain match.
14. **How is employee privacy (PII) protected when calling external LLMs or logging analytics?**
    Only generalized role attributes (`role`, `employment_type`, `location`) reach LLM prompts—never emails, passwords, PAN/Aadhaar, or bank details. `AuditLog` redacts sensitive keys (`_REDACTED_KEYS`), and `QueryLog` omits `user_id` completely.
15. **What is the Confirmation Gate in HR Action Autopilot?**
    The agent only creates a `draft` row in `action_requests`. `MockHRISProvider.submit_*()` is never called automatically by the agent—it only runs when the authenticated user explicitly triggers `POST /api/actions/{id}/confirm` via **Hold-to-Sign**.
16. **How is RBAC enforced so a React UI inspect-element trick cannot bypass it?**
    Authorization is enforced server-side on every FastAPI route via `get_current_user` / `require_roles(...)` JWT verification, and retrieval queries (`hybrid_search` -> Chroma `where` filter & BM25 filter) restrict document chunks to `allowed_access_levels_for_user(user)` inside the database layer.

### Level 4: Streaming, Frontend & System Architecture
17. **Why use SSE (`text/event-stream`) instead of regular JSON REST or WebSockets for Chat?**
    Chat runs a 4–6 step multi-agent graph. SSE streams live `trace_step` updates over standard HTTP POST (`StreamingResponse`) as each node finishes, works cleanly behind proxies/CDNs without WebSocket upgrade complexity, and suits one-way server-to-client progress streaming.
18. **Why do you emit `: connected\n\n` at the start of `stream_chat_turn`?**
    Flushing an SSE comment line immediately commits HTTP `200` headers so reverse proxies (like Cloudflare/Render) don't drop the connection on first-request indexing latency, while `client.ts` ignores empty `data` comment blocks cleanly.
19. **What is Policy Change Intelligence and how does it work?**
    `diff.py` extracts normalized section maps (`Section 2.1`, etc.) between two versions, classifies sections as `added`, `modified`, `removed`, or `unchanged`, runs `difflib` comparisons for plain-language summaries, and checks other active docs for numeric contradictions (such as WFH weekly day limits).
20. **How did you prevent large frontend bundles when adding Motion, D3, and DnD?**
    `App.tsx` converts pages to `React.lazy` with `Suspense` fallbacks inside `LayoutShell` (preventing exit-transition deadlocks), prefetches accessible role routes in the background after login, and `vite.config.ts` splits vendors into separate `manualChunks`.

### Level 5: Deployment, Memory Optimization & Modification Viva Questions
21. **Why did Render Free (512 MB RAM) crash originally, and how did you prove and fix it?**
    We built `backend/app/memory.py` (`/api/admin/memory`) and `scripts/measure_memory.py` to measure process RSS. `sentence-transformers` + PyTorch hit `647.41 MB` on model load and `1000.07 MB` peak during indexing. Replacing it with quantized ONNX `fastembed` (`BAAI/bge-small-en-v1.5`), lazy loading, single worker (`--workers 1`), `200 DPI` page-by-page OCR cleanup, `EMBEDDING_BATCH_SIZE=16`, and build-time pre-indexing dropped peak RSS to `483.64 MB` (`335.25 MB` on pre-indexed chat queries).
22. **Why did switching embeddings from `all-MiniLM-L6-v2` to `BAAI/bge-small-en-v1.5` require re-indexing and threshold tuning?**
    Although both produce 384-d vectors, their embedding spaces and cosine distance distributions differ. Existing Chroma vectors had to be rebuilt (`seed_and_index.py --reset`), and `verification_agent.py` had to expand `_STOPWORDS` (`was`, `were`) and tighten low-overlap guards (`< 0.65`) to keep `hallucination_rate = 0.0` across all 26 eval cases.
23. **What happens on Render Free when a container sleeps or restarts (ephemeral disk)?**
    Because Render Free wipes runtime filesystem changes on restart, `backend/Dockerfile` pre-bakes seeded docs/indexes during `docker build`, startup creates metadata lazily without bulk-indexing RAM spikes, and `scripts/seed_and_index.py` can restore demo users, sample docs, and Chroma/BM25 indexes anytime.
24. **Examiner asks: *"If I want to connect real Workday/Darwinbox instead of MockHRISProvider, what changes?"***
    Create a subclass `WorkdayHRISProvider(HRISProvider)` in `backend/app/tools/hr_actions.py` implementing `submit_leave_request`, `submit_hr_ticket`, and `submit_onboarding_checklist` using Workday REST/OAuth, and instantiate it in `routers/actions.py`—zero agent or frontend changes required.
25. **Examiner asks: *"If I want to swap Groq/Gemini for a local Ollama model or switch embedding backend, how?"***
    Set `EMBEDDING_BACKEND=gemini` or `light` in `.env` (handled in `embeddings.py`), or add an Ollama client branch inside `LLMClient` in `backend/app/llm/client.py`—all three LLM-calling agents automatically pick it up.
26. **Examiner asks: *"Does the system still work if no LLM API key is configured or the LLM quota expires?"***
    Yes. `QueryAgent`, `VerificationAgent`, and `ActionResponseAgent` wrap `LLMClient.generate_json()` in `try/except LLMUnavailableError` and seamlessly fall back to deterministic keyword/regex intent classification, deterministic sufficiency/conflict scoring, and extractive sentence-level citation synthesis.
27. **Examiner asks: *"How would I change the sufficiency threshold or OCR low-confidence warning without editing code?"***
    Log in as Admin (`rohan.admin@kestrel.demo`), open **Settings** (`/admin/settings`), adjust the **Sufficiency Threshold** slider (live dial preview) or **OCR Low-Confidence Warning (%)**, and save—which updates `AppSetting` in SQLite immediately and logs `settings_updated` to `AuditLog`.
28. **Examiner asks: *"How do you edit the 10-step Demo script or test evaluation cases?"***
    Edit `DEMO_STEPS` in `frontend/src/config/demoSteps.ts` for presenter order/questions, and edit `eval/test_cases.json` to add new benchmark prompts tested via `POST /api/admin/eval/run` or `pytest`.

---

### Quick Viva Cheat-Card (Numbers to Remember)
- **Embeddings:** `fastembed` (`BAAI/bge-small-en-v1.5`), **384 dimensions**, batch size **16**
- **Chunking:** **850 chars** max, **120 chars** overlap, RRF **`k = 60`**, active boost **`1.15×`**
- **Thresholds:** Sufficiency **`0.65`**, max investigation loops **`2`**, OCR min chars/page **`50`**, OCR DPI **`200`**, low-OCR warning **`< 70%`**, max upload **`15 MB`**, max PDF **`40 pages`**
- **Measured Metrics:** **`11/11` pytest**, **`26/26` eval (`1.0` citation, `1.0` abstain, `0.0` hallucination)**, Peak RSS **`1000.07 MB -> 483.64 MB`** (`335.25 MB` pre-indexed chat)
