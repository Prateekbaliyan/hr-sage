[Insert College / Project Logo]

# HR SAGE

## Enterprise HR Copilot – Agentic RAG Assistant

---

## Project Description

HR SAGE is a policy-aware enterprise HR assistant that turns scattered PDF, Word, and scanned notice-board policy files into verified answers and confirmation-gated HR workflows in seconds. Employees routinely spend time searching multiple documents or emailing HR about leave rules, reimbursements, onboarding, and hybrid work policies, while conventional chatbots risk guessing when clauses are missing, scanned, outdated, or contradictory.

The system pairs a React 19 + TypeScript frontend (`frontend/src`) with a Python FastAPI backend (`backend/app`) and SQLite persistence. Approved documents are parsed page by page with automatic optical character recognition (OCR, converting scanned images to searchable text via Tesseract and RapidOCR), indexed in both ChromaDB (using `fastembed` ONNX `BAAI/bge-small-en-v1.5` embeddings) and `rank_bm25`, and orchestrated through a conditional LangGraph multi-agent workflow. Every response is streamed live over Server-Sent Events (SSE) alongside an inline citation drawer, execution trace map, and confirmation-gated action cards.

Instead of generating an answer immediately after search, HR SAGE separates retrieval from verification through an evidence gate. When internal evidence is missing, stale, conflicting, or low-confidence OCR, the assistant autonomously re-queries, falls back strictly to allowlisted Indian statutory portals, asks targeted clarification questions, or escalates cleanly to HR.

---

## Objectives

- Automate internal HR policy lookup by converting PDF, DOCX, and scanned image documents into a searchable hybrid index with page-level citations.
- Verify retrieval sufficiency, effective version freshness, OCR confidence, and cross-document contradictions deterministically before allowing a policy answer.
- Separate read-only Q&A from state-changing HR workflows by gating all leave, ticket, and onboarding submissions behind explicit user confirmation.
- Restrict document access and administrative consoles strictly through server-side JWT authentication and role-based access control across Employee, Intern, HR, and Admin accounts.
- Keep deployment costs near zero by fitting the full backend runtime under Render's 512 MB free-tier memory ceiling using quantized ONNX embeddings and single-worker lazy loading.

---

## Key Features

- **Evidence Passport**: Opens a side drawer showing document name, version, section, page, effective date, sufficiency score, and highlighted passage for every inline citation.
- **Live Execution Trace & Sufficiency Dial**: Visualizes Query, Retrieval, Verification, Investigation loops, External Search branches, and confidence thresholds on an interactive pipeline map.
- **Hybrid RAG + Multi-Page OCR**: Combines Chroma semantic search and BM25 keyword ranking while automatically running Tesseract or RapidOCR on scanned PDF pages and images.
- **Smart Clarification & Safe Escalation**: Detects missing employee context (`employment_type`, `location`) with one-click chips, or abstains and creates an HR ticket when evidence fails verification.
- **HR Action Autopilot (Hold-to-Sign)**: Pre-fills editable Leave Request, HR Ticket, or Onboarding Checklist drafts that submit to `MockHRISProvider` only after a press-and-hold signature.
- **Policy Change Intelligence**: Compares uploaded policy revisions against prior versions via section redline diffs (`added`, `modified`, `removed`) and flags cross-document conflicts.
- **HR Escalation Inbox & FAQ Insights**: Gives HR a draggable Kanban board (`Open`, `Flagged Gap`, `Answered`) alongside a D3 cluster bubble map of repeated employee questions.
- **Admin Governance & Evaluation Suite**: Provides RBAC user management, PII-scrubbed audit logging, live sufficiency/OCR settings, RSS memory telemetry, and a 26-case evaluation runner.

---

## Use Cases / Scenarios

### Scenario 1: Grounded Scanned-Policy Answer for a Full-Time Employee
Aarav Mehta (Full-Time Engineer, Pune) needs to know the late-night airport cab reimbursement cap before booking travel. He asks HR SAGE on the Chat Desk, which retrieves the scanned *Travel Reimbursement Addendum* via hybrid search, passes verification (`VERIFIED`), and displays the `SCANNED · OCR` confidence badge alongside an Evidence Passport highlighting the exact rupee cap.

### Scenario 2: Role-Restricted Access and Smart Clarification for an Intern
Diya Sharma (Intern, Delhi) asks how many paid leave days she receives without specifying her location or employment tier when context chips are cleared. If context is absent, HR SAGE emits quick-reply clarification chips; once identified as an Intern, server-side RBAC automatically hides `full_time`-only reimbursement addenda and cites only intern-applicable rules.

### Scenario 3: Conflict Detection, HR Triage, and Gap Tracking
An employee asks whether working from home 3 days a week from Delhi without manager approval is permitted. Verification detects a contradiction between *Leave and Attendance Policy (v2)* and *Company Procedures (v1)*, safely abstains (`ESCALATE`), creates a ticket in Meera Nair's (HR) Escalation Inbox with full evidence and trace attached, and lets Meera reply and flag the policy gap on the FAQ Insights dashboard.

### Scenario 4: Policy Versioning, Redline Diff, and System Audit
Rohan Kulkarni (System Admin) uploads an updated PDF policy, inspects per-page OCR confidence in the 3-pane OCR Inspector, and reviews the synchronized redline diff against the superseded version. He then tunes the verification threshold slider on the Settings page and runs the built-in Evaluation Suite (`POST /api/admin/eval/run`) to verify zero regressions in citation accuracy or hallucination rate.

---

## Technical Architecture

### Architecture Overview

```mermaid
flowchart TD
    User["Employee / HR / Admin"] --> Web["Web Chat & Desk (React + Vite Frontend)"]
    Web -->|"JWT + REST + SSE"| API["Backend API (FastAPI + RBAC)"]
    API --> AM["Agent Manager (LangGraph StateGraph)"]

    AM --> QA["Query Agent"]
    QA -->|"missing context"| ARA["Action / Response Agent"]
    QA -->|"ready"| RA["Retrieval Agent"]

    Docs["HR Documents (PDF / DOCX / Scanned Images)"] -->|"PyMuPDF + Tesseract / RapidOCR"| Index["Search Index (ChromaDB + BM25)"]
    RA -->|"Hybrid RRF + RBAC"| Index

    RA --> VA["Verification Agent"]
    VA -->|"INVESTIGATE (max 2 loops)"| RA
    VA -->|"WEB_SEARCH"| Ext["External Sources (Allowlisted .gov.in)"]
    Ext --> VA
    VA -->|"ANSWER / PREPARE_ACTION / ESCALATE"| ARA

    ARA -->|"Hold-to-Sign Confirm"| Tools["HR Tools (MockHRISProvider)"]
    ARA -->|"Citations + Trace SSE"| Web
```

*Caption: System architecture showing Web Chat & Desk, Backend API, Agent Manager, four specialized LangGraph agents, Search Index, HR Tools, and External Sources.*

### System Components

- **Web Chat & Desk (`frontend/src/pages/*`, `frontend/src/components/*`)**: React 19 + TypeScript interface featuring lanyard login, streaming chat desk, Evidence Passport, SVG trace map, and HR/Admin consoles.
- **Backend API (`backend/app/main.py`, `auth.py`, `models.py`, `routers/*`)**: FastAPI service handling JWT authentication, server-side RBAC, SQLite ORM persistence, audit logging, and SSE endpoints.
- **Agent Manager (`backend/app/agents/graph.py`, `state.py`)**: Compiled LangGraph `StateGraph` routing turns conditionally between understanding, retrieval, investigation loops, web search, and response.
- **Query Agent & Verification Agent (`backend/app/agents/query_agent.py`, `verification_agent.py`)**: Extracts non-PII query intent/entities and scores sufficiency, groundedness, OCR trust caps, and cross-document conflicts.
- **Retrieval Agent & Search Index (`backend/app/retrieval/hybrid.py`, `embeddings.py`, `vector_store.py`, `bm25_store.py`)**: Merges `fastembed` (`BAAI/bge-small-en-v1.5`) Chroma vector hits with `BM25Okapi` scores using Reciprocal Rank Fusion filtered by user access level.
- **HR Documents & Ingestion (`backend/app/ingestion/parser.py`, `ocr.py`, `diff.py`, `pipeline.py`)**: Streams PDFs page by page at 200 DPI, runs Tesseract/RapidOCR only on image-heavy pages, and computes policy redline diffs.
- **HR Tools & External Sources (`backend/app/tools/hr_actions.py`, `web_search.py`, `llm/client.py`)**: Connects confirmation-gated leave/ticket/checklist actions (`MockHRISProvider`), allowlisted web search (`ddgs`/Tavily), and Groq/Gemini JSON-mode LLM calls.

### Data Flow

1. **Web Chat & Desk** authenticates via JWT and submits a user question to `POST /api/chat/conversations/{id}/stream` on **Backend API**.
2. **Agent Manager** opens the SSE stream immediately (`: connected`) and routes the inquiry to **Query Agent** to infer intent, domain, and any missing context (`employment_type` or `location`).
3. If context is complete, **Retrieval Agent** queries **Search Index** (`ChromaDB + BM25` via `hybrid_search`) with server-side RBAC filtering; otherwise **Action / Response Agent** immediately returns clarification chips.
4. **Verification Agent** checks OCR confidence, keyword coverage, semantic similarity, and contradictions, triggering **Agent Manager** to loop back to **Retrieval Agent** (`INVESTIGATE`, up to 2 rounds) or query **External Sources** (`WEB_SEARCH` on allowlisted `.gov.in` domains) if internal evidence is insufficient.
5. **Action / Response Agent** synthesizes the grounded answer (or creates an escalation `Ticket` / editable `ActionRequest` draft) and streams trace steps plus citations back to **Web Chat & Desk**.
6. When the employee completes Hold-to-Sign on a draft card, **Backend API** commits the action through **HR Tools** (`MockHRISProvider`) and logs an audit entry.

---

## Project Workflow

1. **Environment & Foundations**
   - Activity 1.1: Configure environment, SQLite schema, and RBAC auth
   - Activity 1.2: Generate synthetic policy corpus and seed demo accounts
2. **RAG & OCR Ingestion Pipeline**
   - Activity 2.1: Implement page-wise PDF/DOCX parser and lazy OCR fallback
   - Activity 2.2: Build hybrid Chroma + BM25 retrieval with RRF and RBAC filtering
3. **Agentic Workflow & Backend APIs**
   - Activity 3.1: Wire the LangGraph StateGraph and four specialized agents
   - Activity 3.2: Stream execution traces over SSE and guard external web search
4. **HR Actions, Diffs & Analytics**
   - Activity 4.1: Implement confirmation-gated MockHRISProvider actions and audit logging
   - Activity 4.2: Add section-level policy redline diff and HR inbox/insights APIs
5. **Interactive Frontend & Design System**
   - Activity 5.1: Build design tokens, lanyard badge login, and Chat Desk trace/evidence UI
   - Activity 5.2: Implement HR Kanban, D3 cluster map, OCR inspector, and Presenter Demo mode
6. **Memory Optimization & Ephemeral Persistence**
   - Activity 6.1: Measure RSS baseline and swap PyTorch for quantized `fastembed` ONNX
   - Activity 6.2: Pre-index sample docs at Docker build and add `seed_and_index.py`
7. **Verification & Cloud Deployment**
   - Activity 7.1: Execute automated pytest suite and 26-case evaluation benchmark
   - Activity 7.2: Deploy backend on Render (Docker) and frontend on Vercel (SPA + CORS)

---

## Prerequisites

### Technical Knowledge
- Python 3 fundamentals, FastAPI REST/SSE basics, and SQLAlchemy ORM
- Basic React, TypeScript, and Vite frontend component concepts
- Core RAG concepts: chunking, embeddings, BM25, and cosine similarity
- Git branching and Docker container basics

### Software Requirements
- **Python 3.12+** (tested locally on Python `3.14.2` and Docker `python:3.12-slim`)
- **Node.js 20+ / 22** with `npm` (for Vite + React 19 build)
- **Tesseract OCR (`tesseract-ocr`)** (optional locally; `rapidocr` auto-fallbacks; installed in Docker)
- Modern Chromium browser, VS Code, and Docker (optional for container runs)

### API / Account Requirements
- **Groq or Google Gemini API key** (free tier works; deterministic extractive fallback runs without keys)
- **Tavily API key** (optional; DuckDuckGo via `ddgs` requires **no API key**)
- **GitHub, Render, and Vercel accounts** (free tiers; Hugging Face/Docker GPU **not needed**)
- **No paid vector database or external HRIS account needed** (ChromaDB and SQLite run locally)

---

## Milestones & Activities

### Milestone 1: Environment & Foundations
Establish the repository structure, configuration validation, SQLite ORM models, JWT authentication, and synthetic demo dataset so every downstream module reads consistent schema and permissions.

#### Activity 1.1: Configure environment, SQLite schema, and RBAC auth
Create typed configuration in `backend/app/config.py` using `pydantic-settings` and enforce password hashing (`bcrypt`), HS256 JWT tokens (`PyJWT`), and role/tier access levels in `backend/app/auth.py`. Activate a Python virtual environment and install dependencies with `pip install --prefer-binary -r backend/requirements.txt`.

```python
# backend/app/auth.py (RBAC document access calculation)
def allowed_access_levels_for_user(user: User) -> list[str]:
    if user.role == "admin":
        return ["all", "full_time", "intern", "hr_only", "admin_only"]
    if user.role == "hr":
        return ["all", "full_time", "intern", "hr_only"]
    levels = ["all"]
    if user.employment_type == "full_time":
        levels.append("full_time")
    elif user.employment_type == "intern":
        levels.append("intern")
    return levels
```
*Caption: Server-side RBAC access-level calculation enforced before vector and keyword retrieval.*

> **Warning:** Never commit `.env` or `SECRET_KEY`; copy `.env.example` to `.env` locally and set `SECRET_KEY` explicitly in cloud environment panels.

#### Activity 1.2: Generate synthetic policy corpus and seed demo accounts
Run `scripts/generate_sample_docs.py` to generate synthetic PDF, DOCX, scanned PDF, mixed native/scanned PDF, poor-quality scan, and JPG circular files under `data/sample_docs/`, then populate demo users (`employee`, `intern`, `hr`, `admin`) and document metadata in `backend/app/seed.py`.

```text
Synthetic Demo Accounts (password in UI chips):
- Aarav Mehta (Full-Time, Pune): aarav.employee@kestrel.demo
- Diya Sharma (Intern, Delhi): diya.intern@kestrel.demo
- Meera Nair (HR Partner, Pune): meera.hr@kestrel.demo
- Rohan Kulkarni (System Admin, Bengaluru): rohan.admin@kestrel.demo
```
*Caption: Four seeded synthetic staff accounts across all RBAC tiers.*

**Checkpoint:** Starting `uvicorn app.main:app --app-dir backend --port 8000` serves `GET /api/health` (`{"status":"ok"}`) and authenticates all 4 demo accounts.

---

### Milestone 2: RAG & OCR Ingestion Pipeline
Extract clean text from digital and scanned HR policies while maintaining per-page OCR confidence telemetry and merging dense + sparse search with RBAC filtering.

#### Activity 2.1: Implement page-wise PDF/DOCX parser and lazy OCR fallback
In `backend/app/ingestion/parser.py` and `ocr.py`, inspect native text per PDF page first; whenever character count is below `ocr_min_chars_per_page` (`50`), render that single page at `ocr_dpi=200`, preprocess with Pillow (`autocontrast` + contrast boost), run Tesseract with lazy `RapidOCR` fallback, and close bitmaps immediately.

```python
# backend/app/ingestion/parser.py (page-by-page memory cleanup)
pix = page.get_pixmap(dpi=ocr_dpi)
img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
del pix
try:
    ocr_res = run_ocr_on_image(img, language=ocr_language, force_fallback=force_rapidocr)
finally:
    img.close()
    del img
    gc.collect()
```
*Caption: Page-by-page rasterization and explicit image cleanup during PDF OCR.*

#### Activity 2.2: Build hybrid Chroma + BM25 retrieval with RRF and RBAC filtering
In `backend/app/retrieval/embeddings.py`, `vector_store.py`, `bm25_store.py`, and `hybrid.py`, compute 384-dimensional embeddings (`BAAI/bge-small-en-v1.5`), filter both Chroma and BM25 candidates by `allowed_access_levels`, merge ranks with Reciprocal Rank Fusion (`rrf_k = 60`), and apply a `1.15` preference boost to `active` policy versions over `superseded` ones.

```python
# backend/app/retrieval/hybrid.py (Reciprocal Rank Fusion merging)
for rank, hit in enumerate(vector_hits, start=1):
    cid = hit["chunk_id"]
    entry = merged.setdefault(cid, {..., "vector_score": hit["vector_score"], "bm25_score": 0.0, "rrf_score": 0.0})
    entry["rrf_score"] += 1.0 / (rrf_k + rank)
for rank, hit in enumerate(bm25_hits, start=1):
    cid = hit["chunk_id"]
    entry = merged.setdefault(cid, {..., "vector_score": 0.0, "bm25_score": hit["bm25_score"], "rrf_score": 0.0})
    entry["rrf_score"] += 1.0 / (rrf_k + rank)
```
*Caption: RRF scoring combining dense Chroma similarity and BM25 lexical rankings.*

**Checkpoint:** `POST /api/debug/retrieve` returns ranked active chunks with RRF/Vector/BM25 scores and respects Intern vs Full-Time vs HR access filters.

---

### Milestone 3: Agentic Workflow & Backend APIs
Coordinate specialized agents via LangGraph so answers pass verification checks and stream intermediate reasoning steps live to the browser.

#### Activity 3.1: Wire the LangGraph StateGraph and four specialized agents
In `backend/app/agents/graph.py`, `query_agent.py`, `retrieval_agent.py`, `verification_agent.py`, and `action_response_agent.py`, connect conditional routing edges: missing employee context jumps directly to `CLARIFY`, low verification sufficiency (`< 0.65`) triggers up to 2 `INVESTIGATE` loops, statutory gaps trigger `WEB_SEARCH` (`search_trusted_web`), and unresolvable/conflicting/low-OCR (`< 70%`) cases route to `ESCALATE`.

```python
# backend/app/agents/graph.py (conditional routing after Verification Agent)
def _route_after_verification(state: AgentState) -> str:
    decision = state.get("decision", "ANSWER")
    if decision == "INVESTIGATE":
        return "investigate"
    if decision == "WEB_SEARCH":
        return "web_search"
    return "respond"
```
*Caption: LangGraph conditional edge choosing between autonomous re-search, external search, or final response.*

#### Activity 3.2: Stream execution traces over SSE and guard external web search
In `backend/app/routers/chat.py`, flush `: connected\n\n` immediately on `POST /api/chat/conversations/{id}/stream` and emit `trace_step` and `complete` SSE events. In `backend/app/tools/web_search.py`, filter external results strictly to allowlisted domains (`labour.gov.in`, `epfindia.gov.in`, `incometaxindia.gov.in`, `esic.gov.in`, `india.gov.in`).

**Checkpoint:** Running `.\.venv\Scripts\pytest.exe tests\test_phase3_agents_sse.py -v` passes live SSE multi-step agent streaming and web allowlist tests.

---

### Milestone 4: HR Actions, Diffs & Analytics
Enable actionable employee HR requests behind explicit confirmation, policy change comparison for HR, and anonymized FAQ gap analytics.

#### Activity 4.1: Implement confirmation-gated MockHRISProvider actions and audit logging
Define `HRISProvider` and `MockHRISProvider` in `backend/app/tools/hr_actions.py` generating reference IDs (`KSL-LV-...`, `KSL-TK-...`, `KSL-OB-...`). Requests remain `draft` in SQLite until the user calls `POST /api/actions/{id}/confirm`, which invokes the mock provider and logs a PII-scrubbed event via `record_audit()` in `backend/app/audit.py`.

#### Activity 4.2: Add section-level policy redline diff and HR inbox/insights APIs
Compute section-level version diffs (`added`, `modified`, `removed`, `unchanged`) in `backend/app/ingestion/diff.py`, expose HR ticket triage endpoints in `routers/tickets.py`, and aggregate anonymized `QueryLog` clusters and policy gaps in `routers/insights.py`.

**Checkpoint:** Draft confirmations update status and audit history cleanly; HR users can triage tickets, flag policy gaps, and inspect version diffs.

---

### Milestone 5: Interactive Frontend & Design System
Build a responsive, keyboard-accessible React interface with Paper and Night Desk editorial themes (`Newsreader`, `IBM Plex Sans`, `IBM Plex Mono`, `Reenie Beanie`) and rich interactive visualizations.

#### Activity 5.1: Build design tokens, lanyard badge login, and Chat Desk trace/evidence UI
Configure themes and spring tokens (`frontend/src/styles/tokens.css`, `motion.ts`), implement draggable lanyard ID cards (`LoginPage.tsx`), and build `ChatDeskPage.tsx` with streaming prose, inline citation peek cards, slide-out `EvidenceDrawer.tsx`, `TraceTimeline.tsx` SVG pipeline + sufficiency dial, `Hold-to-Sign` confirmation (`ActionDraftCard.tsx`), and single-page PDF export (`CaseFileExportModal.tsx`).

```tsx
// frontend/src/App.tsx (lazy-loaded route code-splitting)
const ChatDeskPage = lazy(() => import("./pages/ChatDeskPage").then((m) => ({ default: m.ChatDeskPage })));
const PolicyLibraryPage = lazy(() => import("./pages/PolicyLibraryPage").then((m) => ({ default: m.PolicyLibraryPage })));
const FaqInsightsPage = lazy(() => import("./pages/FaqInsightsPage").then((m) => ({ default: m.FaqInsightsPage })));
```
*Caption: Route-level `React.lazy` splitting combined with background prefetching in `LayoutShell.tsx`.*

#### Activity 5.2: Implement HR Kanban, D3 cluster map, OCR inspector, and Presenter Demo mode
Build `@dnd-kit/core` Escalation Kanban (`EscalationInboxPage.tsx`), `d3-force` question cluster bubble map (`FaqInsightsPage.tsx`), 3-pane synchronized OCR Inspector (`OcrPreviewModal.tsx`), split-flap Evaluation Console (`AdminEvalPage.tsx`), and the 10-step keyboard-navigable Presenter Panel (`DemoPresenterPanel.tsx`, `demoSteps.ts`).

**Checkpoint:** Running `npm run build --prefix frontend` compiles cleanly with zero TypeScript errors and zero chunks exceeding Vite's 500 kB warning limit.

---

### Milestone 6: Memory Optimization & Ephemeral Persistence
Eliminate Out-Of-Memory (`502 Bad Gateway`) crashes on Render Free (512 MB RAM) without removing features or altering API contracts.

#### Activity 6.1: Measure RSS baseline and swap PyTorch for quantized `fastembed` ONNX
Add `backend/app/memory.py`, admin telemetry `GET /api/admin/memory`, and `scripts/measure_memory.py`. Replace `sentence-transformers`/`torch` in `backend/requirements.txt` and `embeddings.py` with `fastembed>=0.5.0` (`BAAI/bge-small-en-v1.5`, `threads=1`, `EMBEDDING_BATCH_SIZE=16`) behind `EMBEDDING_BACKEND` (`fastembed`, `gemini`, `light`), calibrate verification guards in `verification_agent.py`, and enforce `MAX_UPLOAD_MB=15` and `MAX_PDF_PAGES=40` in `routers/documents.py`.

#### Activity 6.2: Pre-index sample docs at Docker build and add `seed_and_index.py`
Add `scripts/seed_and_index.py` (with `--reset` and `--no-index` modes) for ephemeral restarts, set `MALLOC_ARENA_MAX=2` and `--workers 1` in `backend/Dockerfile`, and run `RUN python scripts/seed_and_index.py` at image build time so runtime startup stays lazy without first-query OCR + weight-download spikes.

**Checkpoint:** `scripts/measure_memory.py` confirms peak RSS drops from `1000.07 MB` to `483.64 MB` (`335.25 MB` on pre-indexed chat turns).

---

### Milestone 7: Verification & Cloud Deployment
Validate functional parity across all automated tests and evaluation prompts, then deploy backend and frontend with cross-origin and SPA routing configured.

#### Activity 7.1: Execute automated pytest suite and 26-case evaluation benchmark
Run `.\.venv\Scripts\pytest.exe tests\ -v` and `app.eval.runner.run_evaluation_suite()` across all 26 cases in `eval/test_cases.json` (`answerable`, `unanswerable`, `outdated`, `conflicting`, `clarification`, `action`), verifying citation accuracy and zero hallucination rate.

#### Activity 7.2: Deploy backend on Render (Docker) and frontend on Vercel (SPA + CORS)
Deploy `backend/Dockerfile` from repo root on Render (`Dockerfile Path: backend/Dockerfile`, Health Check `/api/health`, `CORS_ORIGINS` set to the Vercel domain, `LLM_PROVIDER`, and API keys). Deploy `frontend/` on Vercel with `frontend/vercel.json` SPA rewrites and `VITE_API_BASE_URL` pointing to the Render service URL.

> **Warning:** Render Free tier sleeps after 15 minutes of inactivity (~30–50s wake-up) and wipes ephemeral uploads on container restart; run `python scripts/seed_and_index.py` if custom re-indexing is needed on persistent disks.

**Checkpoint:** Deployed `/api/health` returns `{"status":"ok"}`, browser page refreshes on `/login` and `/desk` load cleanly without `404`, and live SSE chat answers stream with citations.

---

## Exploring the Application

### Login Page (`/login`)
[Screenshot — Login Page with Lanyard ID Cards & Badge Reader]

*Caption: Staff desk login screen displaying Kestrel Systems synthetic-data notice and interactive lanyard passes.*

Users can drag or click any of the four staff lanyard passes (Employee, Intern, HR, Admin) onto the badge reader slot or enter credentials manually.

### Home Overview & Chat Desk Input (`/home`, `/desk`)
[Screenshot — Chat Desk Empty State with Sticky-Note Prompts & Context Chips]

*Caption: Role-aware workspace and Chat Desk showing sticky-note starter prompts and editable role/location chips.*

Employees enter natural-language HR queries or click/drag sticky-note questions into the input bar, while context chips display active `employment_type` and `location` filters validated server-side.

### Live Execution Trace (Processing State) (`/desk`)
[Screenshot — Live SSE Execution Trace Pipeline Map]

*Caption: Real-time SVG agent pipeline showing active steps, investigation loop arcs, and external web branches.*

While agents process a turn over SSE, the trace timeline updates step-by-step across `Ask → Understand → Retrieve → Verify → Decide → Act` with live timing and clickable step inspection.

### Verified Answer, Evidence Passport & Export (Results Section) (`/desk`)
[Screenshot — Grounded Answer, Stamps, Sufficiency Dial & Evidence Passport Drawer]

*Caption: Verified policy answer with `VERIFIED` and `SCANNED · OCR` stamps, inline citation pills, and highlighted Evidence Passport.*

On completion, the user receives:
- **Decision Stamp**: `VERIFIED`, `NEEDS CLARIFICATION`, `ESCALATED`, `EXTERNAL SOURCE`, or `SCANNED · OCR` confidence stamp.
- **Grounded Answer with Inline Citations**: Typewriter-rendered prose with numbered citation tags and cursor-hover peek tooltips.
- **Evidence Passport Drawer**: Document name, version, section, page, effective date, sufficiency score, and mustard-highlighted supporting passage.
- **Execution Trace & Sufficiency Dial**: Semicircle threshold gauge, expandable per-agent inputs/outputs, and **Export Case File** (printable PDF view + Copy as JSON).
- **Interactive Follow-Ups**: Staggered clarification chips or editable **Hold-to-Sign** Action Draft Cards (`KSL-LV-...` / `KSL-TK-...` / `KSL-OB-...`) tracked on **My Requests** (`/requests`).

### Policy Library, 3-Pane OCR Inspector & Redline Diff (`/policies`, `/admin/documents`)
[Screenshot — Document Shelf, 3-Pane OCR Inspector & Policy Change Diff Modal]

*Caption: Policy document shelf alongside the synchronized redline diff and 3-pane OCR confidence inspector.*

HR and Admin users browse version shelves, inspect scanned pages side-by-side with per-page confidence strips and Re-run OCR controls, and compare policy revisions using change filters (`added`, `modified`, `removed`).

### HR Escalation Inbox & FAQ Insights (`/hr/inbox`, `/hr/insights`)
[Screenshot — HR Escalation Kanban Board & D3 FAQ Cluster Map]

*Caption: Three-column HR escalation board and interactive D3 bubble map highlighting repeated query topics.*

HR Partners drag escalated tickets between `Open`, `Flagged Gap`, and `Answered` columns, inspect full evidence and trace context, and filter anonymized FAQ clusters linked to policy gap notes.

### Admin Consoles & Evaluation Suite (`/admin/users`, `/admin/audit`, `/admin/settings`, `/admin/eval`)
[Screenshot — Admin Evaluation Suite Metrics & Split-Flap Case Results]

*Caption: Admin Evaluation runner displaying pass rate, citation accuracy, abstain rate, hallucination rate, and CSV export.*

System Admins provision accounts, inspect relative-timestamped audit logs with Live Tail, adjust verification thresholds against a live dial preview, monitor process RSS via `/api/admin/memory`, and run `eval/test_cases.json` with CSV export.

---

## Results / Outcomes

- **Objective 1 & 2 (Accuracy & Verification Safety) — Met:** `run_evaluation_suite` scored **26 / 26 cases passed (`1.0` pass rate)** with **`1.0` citation accuracy**, **`1.0` correct abstain rate**, **`0.0` hallucination rate**, **`1.0` clarification rate**, and **`90.6 ms`** deterministic average latency across `eval/test_cases.json`.
- **Objective 3 & 4 (End-to-End Integration & RBAC Security) — Met:** All **11 / 11 backend tests** in `.\.venv\Scripts\pytest.exe tests\ -v` passed, verifying JWT/RBAC isolation (`403` for non-admins/restricted tiers), Tesseract/RapidOCR fallback, hybrid RRF ranking, SSE streaming, confirmation-gated HRIS mocks, policy diffs, HR inbox/insights, and eval CSV export.
- **Objective 5 (Free-Tier Memory Budget <= 512 MB) — Met:** Measured via `scripts/measure_memory.py`, peak process RSS dropped from **`1000.07 MB` to `483.64 MB`** (`model_load` down from `647.41 MB` to `320.84 MB`, `-50.4%`; pre-indexed chat query peak **`335.25 MB`**).
- **Frontend Production Build — Met:** `npm run build --prefix frontend` (`tsc -b && vite build`) succeeded cleanly with zero TypeScript errors and route/vendor chunk splitting (`index` JS `271.54 kB`, `86.01 kB` gzip; no chunks over 500 kB).
- **Observed Constraints — Noted Honestly:** Live automated browser screenshot capture and Lighthouse runs were not executed cleanly inside the tool sandbox (tested via live HTTP probes and manual browser usage on Vercel + Render), and Render Free tier remains subject to ~30–50s cold starts and ephemeral disk resets on restart.

---

## Future Scope

- **Managed PostgreSQL + pgvector Storage**: Replace ephemeral local SQLite and Chroma storage so uploaded policy versions, tickets, and audit logs persist across free/cloud container restarts.
- **Real HRIS & Identity Integration**: Implement concrete Workday or Darwinbox connectors behind the existing `HRISProvider` abstract base class alongside enterprise SSO.
- **Multilingual Indian Policy Support**: Extend OCR language packs (`hin` and regional scripts) and translated query/response synthesis for non-English staff queries.
- **Live Browser CI & Evaluation Regression Gates**: Add automated Playwright end-to-end checks and Lighthouse accessibility/performance budgets in GitHub Actions before deployment.
- **Incremental Async Ingestion Queue**: Offload large multi-page PDF OCR uploads to a background worker queue so API threads stay non-blocking under concurrent HR uploads.

---

## Conclusion

HR SAGE proves that an internal HR assistant can move beyond fragile prompt-stuffing chatbots into an auditable, trust-first workflow combining hybrid RAG, page-level OCR, multi-agent verification, and confirmation-gated actions. Built with React 19, FastAPI, LangGraph, ChromaDB, BM25, and quantized `fastembed` ONNX embeddings, the prototype passed 11/11 integration tests, achieved 26/26 (0% hallucination) on its evaluation suite, and fit within a 512 MB free-tier container budget. Its most transferable design pattern—separating retrieval from deterministic verification gates before answering or acting—applies directly to compliance, legal, and IT helpdesk assistants.
