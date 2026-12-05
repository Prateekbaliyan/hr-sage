# HR SAGE Architecture (`docs/ARCHITECTURE.md`)

## System Overview (Exact Section 3 Component Names)

```mermaid
flowchart TD
    Emp["Employee / HR / Admin"] --> Web["Web Chat & Desk (React + Vite Frontend)"]
    Web -->|"JWT + REST + SSE"| Backend["Backend (FastAPI API + RBAC)"]
    Backend --> AM["Agent Manager (LangGraph StateGraph)"]

    AM --> QA["Query Agent"]
    QA -->|"missing context"| ARA["Action / Response Agent"]
    QA -->|"ready"| RA["Retrieval Agent"]

    RA -->|"hybrid RRF + RBAC"| Index["Search Index (Chroma + BM25)"]
    Docs["HR Documents (PDF / DOCX / Scanned / Images)"] -->|"OCR (Tesseract / RapidOCR)"| Index

    RA --> VA["Verification Agent"]
    VA -->|"ANSWER / PREPARE_ACTION / ESCALATE"| ARA
    VA -->|"INVESTIGATE (max 2 loops)"| RA
    VA -->|"WEB_SEARCH"| Ext["External Sources (Allowlisted Domains Only)"]
    Ext --> VA

    ARA -->|"Confirm-gated"| Tools["HR Tools (Mock HRIS Interface)"]
    ARA -->|"Citations + Live Trace"| Web
```

---

## Component Inventory

| Component | Responsibility | Implementation File(s) | Technology |
|---|---|---|---|
| **Web Chat & Desk** | Login, 3-zone ledger desk, live trace timeline, Evidence Passport, HR & Admin consoles | `frontend/src/pages/*`, `frontend/src/components/*` | React 19, TypeScript, Vite, React Router |
| **Backend (API + Auth)** | JWT auth, server-side RBAC, SSE streaming, SQLite persistence, audit logging | `backend/app/main.py`, `auth.py`, `models.py`, `routers/*` | FastAPI, Pydantic v2, SQLAlchemy, SQLite, PyJWT, bcrypt |
| **Agent Manager** | Compiles and streams the conditional LangGraph `StateGraph` | `backend/app/agents/graph.py`, `state.py`, `registry.py` | LangGraph |
| **Query Agent** | Intent, domain, entity extraction, missing-context detection | `backend/app/agents/query_agent.py` | LLM JSON mode + deterministic guards |
| **Retrieval Agent** | Hybrid search with RBAC filtering & autonomous investigation broadening | `backend/app/agents/retrieval_agent.py`, `retrieval/hybrid.py` | Chroma + `rank_bm25` + Reciprocal Rank Fusion |
| **Verification Agent** | Checks source, date, version, OCR confidence, sufficiency, groundedness, conflicts | `backend/app/agents/verification_agent.py` | Deterministic scorers + LLM JSON verification |
| **Action / Response Agent** | Produces cited answers, clarify chips, escalation tickets, and action drafts | `backend/app/agents/action_response_agent.py` | LLM JSON synthesis + SQLite persistence |
| **OCR & Ingestion** | Per-page native vs scanned detection, image preprocessing, section chunking, policy diff | `backend/app/ingestion/ocr.py`, `parser.py`, `chunker.py`, `diff.py`, `pipeline.py` | PyMuPDF, `python-docx`, Pillow, `pytesseract`, `rapidocr` |
| **LLM Wrapper** | Provider-agnostic JSON-mode calls with Pydantic validation | `backend/app/llm/client.py` | `httpx` (Groq `llama-3.3-70b-versatile` & Gemini) |
| **HR Tools** | Abstract HRIS interface + mock leave/ticket/checklist submissions | `backend/app/tools/hr_actions.py` | Python ABC + `MockHRISProvider` |
| **External Sources** | Domain-allowlisted web search fallback | `backend/app/tools/web_search.py` | `ddgs` (DuckDuckGo) / optional Tavily |

---

## Numbered Data Flow (6-Step Workflow)

1. **Ask:** Employee enters a question in `ChatDeskPage.tsx`; `POST /api/chat/conversations/{id}/stream` authenticates the JWT and opens an SSE stream.
2. **Understand:** `Query Agent` extracts intent, domain, entities, and checks if `employment_type` or `location` is missing (sending only non-PII attributes to the LLM). If missing, it routes directly to `CLARIFY`.
3. **Retrieve:** `Retrieval Agent` calls `hybrid_search`, computing local embeddings (`all-MiniLM-L6-v2`) for Chroma and tokenizing for `BM25Okapi`, enforcing `allowed_access_levels_for_user` server-side and merging results with RRF.
4. **Verify:** `Verification Agent` computes sufficiency and groundedness scores, caps sufficiency if the primary passage is low-confidence OCR (`< 70%`), and checks for cross-document contradictions.
5. **Decide:** The `Agent Manager` conditional edge selects `ANSWER`, `PREPARE_ACTION`, `INVESTIGATE` (reformulates query and loops up to `max_investigation_rounds = 2`), `WEB_SEARCH` (allowlisted domains only), or `ESCALATE`.
6. **Act:** `Action / Response Agent` streams the final response, builds the Evidence Passport citations (`highlighted_sentence`, OCR/External/Superseded badges), creates an `ActionRequest` draft (requiring user confirmation) or escalation `Ticket`, and records anonymized analytics in `QueryLog`.
