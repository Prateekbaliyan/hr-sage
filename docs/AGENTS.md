# HR SAGE Specialized Agents (`docs/AGENTS.md`)

All agents share a typed `AgentState` (`backend/app/agents/state.py`) and produce structured Pydantic-validated JSON when calling the LLM (`backend/app/llm/client.py`). Every node appends a timed `TraceStep` to `trace_steps` for live SSE streaming.

---

## 1. Query Agent (`backend/app/agents/query_agent.py`)
- **Responsibility:** Classifies query intent (`policy_question`, `action_request`, `statutory_question`, `general`), identifies the likely HR domain, extracts entities (`leave_type`, `dates`, `days`), and detects missing employee context.
- **Inputs:** `question`, non-PII `user_context` (`role`, `employment_type`, `location`, `job_title`).
- **Outputs:** `QueryAnalysisOut` (`intent`, `domain`, `entities`, `missing_context`, `clarify_question`, `clarify_options`, `search_query`, `action_type`).
- **System Prompt Summary:** Instructs the LLM to classify intent/domain from `DOMAIN_REGISTRY`, extract entities, and flag `missing_context` only when `employment_type` or `location` is `'unspecified'` and required by a role-dependent policy.
- **Decision Rules:**
  - If `missing_context` is non-empty → route to `Action / Response Agent` with `CLARIFY`.
  - Otherwise → route to `Retrieval Agent`.

---

## 2. Retrieval Agent (`backend/app/agents/retrieval_agent.py`)
- **Responsibility:** Queries internal HR policy chunks using `hybrid_search` (Chroma cosine similarity + `BM25Okapi` merged via Reciprocal Rank Fusion).
- **Inputs:** `search_query`, `investigation_round`, authenticated `User` ORM object (for server-side RBAC).
- **Outputs:** `retrieved_chunks` (top 10 deduplicated chunks with `vector_score`, `bm25_score`, `rrf_score`, and full provenance metadata).
- **Decision Rules:**
  - Round 1 searches all accessible active documents (`domain=None`) so cross-domain clauses and potential conflicts are surfaced immediately.
  - Queries mentioning historical terms (`"v1"`, `"old policy"`, `"superseded"`) or Investigation Round 2+ set `include_superseded=True`, while active versions retain a 1.15x RRF boost.

---

## 3. Verification Agent (`backend/app/agents/verification_agent.py`)
- **Responsibility:** Evaluates evidence sufficiency, groundedness, version status, OCR confidence, and cross-document policy conflicts before any answer is generated.
- **Inputs:** `question`, `retrieved_chunks`, `web_results`, `investigation_round`, `runtime_settings`.
- **Outputs:** `VerificationOut` (`sufficiency_score`, `groundedness_score`, `has_conflict`, `conflict_summary`, `decision`, `reasoning`).
- **System Prompt Summary:** Instructs the LLM to verify whether retrieved passages fully support answering the question without guessing and to flag contradictions between active documents.
- **Decision Thresholds & Rules:**
  - `sufficiency_threshold`: default `0.65` (configurable in Admin Settings).
  - `max_investigation_rounds`: default `2`.
  - `ocr_low_confidence_threshold`: default `70.0%`.
  - **Conflict Gate:** If `has_conflict` is true → `ESCALATE`.
  - **OCR Trust Gate:** If the primary supporting chunk has `ocr=True` and `ocr_confidence < 70%`, `sufficiency_score` is capped at `0.42` → `ESCALATE`.
  - **Low Sufficiency:** If `sufficiency_score < 0.65`:
    - If `investigation_round < max_investigation_rounds` and no `web_results` yet → `INVESTIGATE`.
    - Else if `intent == "statutory_question"` and no `web_results` yet → `WEB_SEARCH`.
    - Else → `ESCALATE`.
  - **Sufficient:** If `intent == "action_request"` → `PREPARE_ACTION`, else → `ANSWER`.

---

## 4. Action / Response Agent (`backend/app/agents/action_response_agent.py`)
- **Responsibility:** Generates the final user-facing output and builds Evidence Passport citations or side-effect drafts/tickets.
- **Inputs:** `decision`, `retrieved_chunks`, `web_results`, `verification`, `entities`, DB session, `User`.
- **Outputs:** `answer`, `citations`, `clarify_options`, `action_draft`, `escalated_ticket_id`.
- **System Prompt Summary:** Synthesize a concise answer strictly from provided passages with inline `[Document, version, section, eff. date]` citations, labeling external sources explicitly as `External` and noting company policy priority.
- **Action Safety Rule:** `PREPARE_ACTION` only inserts an `ActionRequest` with `status="draft"`; `MockHRISProvider` is never called until the user explicitly confirms via `POST /api/actions/{id}/confirm`.
