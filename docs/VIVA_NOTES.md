# HR SAGE Viva & Concept Notes (`docs/VIVA_NOTES.md`)

## Core Concepts Explained Simply

### 1. Why RAG (Retrieval-Augmented Generation) Instead of Plain LLM Chat?
A plain LLM relies on stale training weights and has zero knowledge of Kestrel Systems Pvt. Ltd.'s internal leave counts, travel caps, or effective dates—so it hallucinates. RAG indexes company policies locally and supplies verified, up-to-date passages to the model at query time with traceable citations.

### 2. Chunking Strategy (`backend/app/ingestion/chunker.py`)
Instead of blind fixed-size slicing that cuts policy rules in half, the chunker detects `Section X.Y` headings with regex (`SECTION_RE`) and keeps each section intact up to 850 characters (with 120-character overlap only for long sections). Every chunk carries `document_title`, `domain`, `section`, `page`, `version`, `effective_date`, `status`, `access_level`, `ocr`, and `ocr_confidence`.

### 3. OCR Pipeline & Trust Handling (`backend/app/ingestion/ocr.py`, `parser.py`)
- **Trigger:** For every PDF page, PyMuPDF extracts native text first. If a page yields `< 50` characters (`OCR_MIN_CHARS_PER_PAGE`), only that page is rasterized at 300 DPI (`OCR_DPI`) and sent to OCR. Thus a mixed PDF uses native extraction on text pages and OCR on scanned pages.
- **Preprocessing:** Grayscale conversion, `autocontrast`, and `1.35x` contrast boost via Pillow.
- **Engine Fallback:** Uses `pytesseract` when the `tesseract` binary is on `PATH` (e.g., inside Docker), and automatically falls back to `rapidocr` (ONNXRuntime) on laptops without Tesseract.
- **Limits & Safety:** Poor-quality scans produce low confidence (`< 70%`). The Verification Agent caps sufficiency at `0.42` when a low-confidence scan is the primary evidence, routing to `ESCALATE` instead of presenting uncertain OCR text as authoritative policy.

### 4. Embeddings & Hybrid Search (`retrieval/embeddings.py`, `hybrid.py`)
- **Embeddings:** Local `sentence-transformers` (`all-MiniLM-L6-v2`, 384-dim normalized vectors) stored in Chroma (`data/chroma/`). No paid embedding key required.
- **Hybrid Search + RRF:** Dense semantic search (Chroma) catches meaning (*"cab from airport"* ≈ *"airport transfers"*), while sparse keyword search (`BM25Okapi` in `bm25_store.py`) catches exact numbers and acronyms (*"Rs. 1,800"*, *"EPFO"*, *"Section 4.2"*). They are merged via **Reciprocal Rank Fusion**: `score = sum(1 / (60 + rank_i))`, with a `1.15x` preference for `status == "active"`.

### 5. Sufficiency Check & Conflict Detection (`verification_agent.py`)
Sufficiency combines vector similarity, query-keyword coverage, and BM25 presence (plus optional LLM verification) against `SUFFICIENCY_THRESHOLD` (`0.65`). If active chunks from two different documents give contradictory numbers on the same topic (e.g., `Leave and Attendance Policy v2` saying 2 days/week WFH vs `Company Procedures v1` saying 3 days/week), `has_conflict=True` forces `ESCALATE` so HR resolves it.

### 6. Why LangGraph?
LangGraph provides an explicit, cyclic `StateGraph` (`graph.py`) with typed shared state (`AgentState`) and conditional edges. Unlike a linear RAG chain, LangGraph cleanly models loops (`INVESTIGATE` back to `Retrieval Agent`, max 2 rounds), branching (`CLARIFY`, `WEB_SEARCH`, `PREPARE_ACTION`, `ESCALATE`), and node-by-node SSE streaming (`graph.stream(..., stream_mode="updates")`).

### 7. Security & Privacy Design
- **RBAC:** Enforced on the backend in `auth.py` (`require_roles`, `allowed_access_levels_for_user`) across document listing, file download, Chroma/BM25 retrieval queries, HR inbox, insights, and Admin endpoints.
- **Minimum Data to LLM:** Only non-PII attributes (`role`, `employment_type`, `location`, `job_title`) are passed in prompts; `email`, `full_name`, and `employee_id` are withheld.
- **No PII in Audit Logs:** `audit.py` redacts sensitive keys; `QueryLog` omits `user_id` completely.
- **Action Confirmation Gate:** Drafts require an explicit `POST /api/actions/{id}/confirm` call before `MockHRISProvider` executes.

### 8. Limitations
- The assistant supports HR decisions and does not replace HR approval or legal interpretation.
- OCR accuracy degrades on heavily skewed, blurred, or handwritten scans.
- Web search depends on external network availability and only indexes snippets from allowlisted domains.
- HRIS integrations are mocked behind `HRISProvider`.

---

## 25 Likely Viva Questions & Answers

1. **Q: How is HR SAGE different from a standard RAG chatbot?**
   **A:** A standard chatbot retrieves top-k chunks and immediately generates an answer. HR SAGE adds a `Query Agent` (missing-context clarification), a `Verification Agent` (sufficiency, OCR confidence, and conflict checks), an autonomous `INVESTIGATE` loop, allowlisted `WEB_SEARCH`, and confirmation-gated HR actions.
2. **Q: Where is RBAC enforced—frontend or backend?**
   **A:** In the backend (`backend/app/auth.py`). Every document endpoint, file download (`/download`), Chroma `where` filter, BM25 filter, HR inbox, and Admin route verifies the JWT role and `allowed_access_levels_for_user`.
3. **Q: Why use both Chroma and BM25 instead of vector search alone?**
   **A:** Vector embeddings capture semantic similarity, while BM25 excels at exact identifiers (`Section 4.2`, `1,800`, `EPFO`). Merging them with Reciprocal Rank Fusion (`hybrid.py`) improves recall for both natural language and exact policy terms.
4. **Q: What formula does Reciprocal Rank Fusion (RRF) use in your code?**
   **A:** `rrf_score += 1.0 / (60 + rank)` across the vector ranking and BM25 ranking (`backend/app/retrieval/hybrid.py`), multiplied by `1.15` for `status == "active"`.
5. **Q: How does mixed-PDF OCR detection work?**
   **A:** `parser.py` loops page by page over the PDF. If `len(page.get_text("text").strip()) >= 50`, it keeps native text (`ocr=False`). Only pages below 50 characters are rendered with PyMuPDF and passed to `run_ocr_on_image` (`ocr=True`).
6. **Q: What happens if Tesseract is not installed on the evaluator's laptop?**
   **A:** `is_tesseract_available()` in `backend/app/ingestion/ocr.py` checks `shutil.which("tesseract")`. When absent, `run_ocr_on_image` automatically falls back to `rapidocr` (ONNXRuntime, pip-only).
7. **Q: How does HR SAGE prevent hallucinating from a blurry scanned PDF?**
   **A:** Every chunk stores `ocr` and `ocr_confidence`. If the primary supporting chunk is OCR'd with confidence `< 70%`, `verification_agent.py` caps `sufficiency_score` at `0.42` and routes to `ESCALATE`.
8. **Q: How are superseded policy versions handled?**
   **A:** Old versions are marked `status="superseded"` (and synced in Chroma + BM25). Default retrieval filters to `status == "active"`, while historical/investigation queries allow superseded chunks with an active-version boost and display a `SUPERSEDED` badge.
9. **Q: How does Policy Change Intelligence detect what changed?**
   **A:** `backend/app/ingestion/diff.py` parses `Section X.Y` headings from the new and previous `DocumentVersion`, aligns them by normalized section key, classifies each as `added`, `removed`, `modified`, or `unchanged`, and scans other active policies for numeric conflicts.
10. **Q: Can an employee submit a leave request just by chatting?**
    **A:** No. The agent only creates an `ActionRequest` with `status="draft"`. Only an explicit user click on **Confirm & Submit** (`POST /api/actions/{id}/confirm`) invokes `MockHRISProvider` and writes an `AuditLog` entry.
11. **Q: Why put `HRISProvider` behind an abstract base class?**
    **A:** So swapping `MockHRISProvider` for a real HRIS REST client (e.g., Workday or Darwinbox) requires implementing one class without touching the agent graph or UI.
12. **Q: How do you prevent web search from pulling random blog posts?**
    **A:** `backend/app/tools/web_search.py` checks every URL's parsed hostname with `is_domain_allowed(url, allowlist)` so only official allowlisted domains (`epfindia.gov.in`, `labour.gov.in`, etc.) pass through, and marks them `source_type="External"`.
13. **Q: What happens when both an internal policy and an external web source exist?**
    **A:** Internal active policy takes priority; web search only triggers when internal sufficiency is below threshold for statutory topics.
14. **Q: Why does `QueryLog` not store `user_id`?**
    **A:** To preserve employee privacy in HR FAQ Insights while still allowing topic clustering, escalation rates, and policy gap detection (`backend/app/routers/insights.py`).
15. **Q: What does the Execution Trace record at each step?**
    **A:** `step_number`, `workflow_step`, `agent_name`, one-line `summary`, `inputs`, `outputs`, `scores`, `decision`, and `duration_ms` (`backend/app/agents/state.py`).
16. **Q: How is the Execution Trace streamed live to the browser?**
    **A:** `POST /api/chat/conversations/{id}/stream` uses FastAPI `StreamingResponse` (`text/event-stream`) iterating over LangGraph's `compiled.stream(..., stream_mode="updates")` and emitting `event: trace_step` followed by `event: complete`.
17. **Q: Why did you choose `all-MiniLM-L6-v2`?**
   **A:** It is lightweight (~90 MB), runs locally on CPU without external API keys, produces 384-dimensional embeddings, and keeps indexing fast for demos.
18. **Q: How do you ensure LLM outputs don't break downstream agent routing?**
    **A:** `LLMClient.generate_json` (`backend/app/llm/client.py`) enforces JSON mode on Groq/Gemini and validates every response against strict Pydantic schemas (`QueryAnalysisOut`, `VerificationOut`, `SynthesisOut`), retrying once on malformed JSON.
19. **Q: How does the Clarification flow work?**
    **A:** When a rule depends on `employment_type` or `location` and the context chip is `unspecified`, `Query Agent` populates `missing_context` and `clarify_options`. The `Agent Manager` routes straight to `CLARIFY`, displaying quick-reply chips that update conversation context and re-run the query.
20. **Q: How does Autonomous Investigation prevent infinite loops?**
    **A:** `state["investigation_round"]` is incremented on each loop and bounded by `round_idx < max_investigation_rounds` (default `2`) in `verification_agent.py`.
21. **Q: How can an HR user add a topic to FAQ Insights?**
    **A:** Either automatically via low-sufficiency/escalated `QueryLog` clusters or manually by clicking **Add to FAQ / Flag Policy Gap** on any ticket in the **Escalation Inbox** (`POST /api/tickets/{id}/flag-gap`).
22. **Q: What metrics are measured on the Admin Evaluation page?**
    **A:** Pass rate, citation accuracy, correct-abstain rate, hallucination rate, clarification rate, and average latency across `eval/test_cases.json`, exportable as CSV (`backend/app/eval/runner.py`).
23. **Q: How does `backend/Dockerfile` handle OCR differently from local Windows?**
    **A:** `backend/Dockerfile` installs `tesseract-ocr`, `tesseract-ocr-eng`, and `tesseract-ocr-hin` via `apt-get`, so Tesseract runs as the primary engine in Docker while RapidOCR serves as fallback on Windows.
24. **Q: How do you ensure an employee cannot download an `hr_only` PDF directly via URL?**
    **A:** `GET /api/documents/versions/{id}/download` re-checks `version.document.access_level in allowed_access_levels_for_user(current_user)` and returns HTTP `403 Forbidden` if unauthorized.
25. **Q: What happens if a new policy file is uploaded with the same title as an existing document?**
    **A:** `POST /api/documents/upload` marks prior active versions as `superseded` (updating Chroma & BM25 metadata), indexes the new version, and computes the section-by-section redline diff automatically.
