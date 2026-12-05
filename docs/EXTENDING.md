# Extending HR SAGE — Practical Live Recipes (`docs/EXTENDING.md`)

This guide gives exact, minimal file-by-file steps for live practical modifications.

---

## 1. Add a New HR Document Domain (e.g., `it_security`)
1. Add the domain key and description to `DOMAIN_REGISTRY` in [`backend/app/agents/registry.py`](../backend/app/agents/registry.py).
2. Add keywords for the domain to `_DOMAIN_KEYWORDS` in [`backend/app/agents/query_agent.py`](../backend/app/agents/query_agent.py) and update the `Literal[...]` in `QueryAnalysisOut` ([`backend/app/agents/state.py`](../backend/app/agents/state.py)).
3. Add the `<option value="it_security">IT Security</option>` entry to the domain `<select>` in [`frontend/src/pages/DocumentsManagePage.tsx`](../frontend/src/pages/DocumentsManagePage.tsx) and [`frontend/src/pages/RetrievalDebugPage.tsx`](../frontend/src/pages/RetrievalDebugPage.tsx).

---

## 2. Add a New HR Tool / Action (e.g., `asset_request`)
1. Register `"asset_request"` in `ACTION_REGISTRY` ([`backend/app/agents/registry.py`](../backend/app/agents/registry.py)).
2. Add `submit_asset_request(self, payload: dict) -> str` to `HRISProvider` and `MockHRISProvider` in [`backend/app/tools/hr_actions.py`](../backend/app/tools/hr_actions.py).
3. Allow `"asset_request"` in `create_action_draft` and `confirm_action` inside [`backend/app/routers/actions.py`](../backend/app/routers/actions.py).
4. Add trigger regex in `_ACTION_PATTERNS` ([`backend/app/agents/query_agent.py`](../backend/app/agents/query_agent.py)) and a payload template in `_build_action_draft` ([`backend/app/agents/action_response_agent.py`](../backend/app/agents/action_response_agent.py)).
5. Render its editable form fields in [`frontend/src/components/ActionDraftCard.tsx`](../frontend/src/components/ActionDraftCard.tsx).

---

## 3. Change the Sufficiency Threshold
- **Without editing code:** Log in as Admin → **Settings** (`/admin/settings`) → update **Sufficiency Threshold** (persisted in SQLite `app_settings`).
- **Default in `.env`:** Update `SUFFICIENCY_THRESHOLD=0.70` in `.env` (and `.env.example`).

---

## 4. Add a Metadata Filter to Hybrid Retrieval (e.g., `location`)
1. Store the metadata field on each `PolicyChunk` inside `chunk_extracted_pages` ([`backend/app/ingestion/chunker.py`](../backend/app/ingestion/chunker.py)).
2. Add the optional parameter to `query_vectors` ([`backend/app/retrieval/vector_store.py`](../backend/app/retrieval/vector_store.py)), `query_bm25` ([`backend/app/retrieval/bm25_store.py`](../backend/app/retrieval/bm25_store.py)), and `hybrid_search` ([`backend/app/retrieval/hybrid.py`](../backend/app/retrieval/hybrid.py)).
3. Pass the filter from `run_retrieval_agent` ([`backend/app/agents/retrieval_agent.py`](../backend/app/agents/retrieval_agent.py)).

---

## 5. Add a New Agent Node to LangGraph (e.g., `compliance_agent`)
1. Write `run_compliance_agent(state: AgentState) -> dict` in a new file `backend/app/agents/compliance_agent.py`, appending a `make_trace_step(...)` entry.
2. Register the node and wire edges inside `build_agent_graph` in [`backend/app/agents/graph.py`](../backend/app/agents/graph.py) (`graph.add_node("compliance_agent", ...)` and `graph.add_edge(...)`).
3. Document it in `AGENT_REGISTRY` ([`backend/app/agents/registry.py`](../backend/app/agents/registry.py)).

---

## 6. Add a New API Endpoint + UI Element
1. Define Pydantic request/response models in [`backend/app/schemas.py`](../backend/app/schemas.py).
2. Add the route in the relevant router under `backend/app/routers/` (use `Depends(require_roles(...))` if role-restricted).
3. Add TypeScript interface + `apiFetch<T>` call in [`frontend/src/api/client.ts`](../frontend/src/api/client.ts) and render it in the target React page under `frontend/src/pages/`.

---

## 7. Tune OCR (Language, DPI, Minimum-Chars Threshold)
- **Runtime (Admin UI):** Go to **Settings** (`/admin/settings`) and change **OCR Minimum Chars / Page** (default `50`), **OCR Render DPI** (default `300`), **OCR Language** (`eng`, `hin`, `eng+hin`), or **OCR Low-Confidence Warning (%)** (default `70`).
- **Per-document re-run:** Open **Documents & OCR** → **Inspect / OCR** on any document version → choose DPI/language → click **Re-run OCR & Re-index**.

---

## 8. Add a New File Type to Ingestion (e.g., `.txt` or `.md`)
1. Add the extension to `SUPPORTED_EXTS` in [`backend/app/routers/documents.py`](../backend/app/routers/documents.py).
2. Add an `if ext == "md":` branch in `parse_document_pages` ([`backend/app/ingestion/parser.py`](../backend/app/ingestion/parser.py)) returning `[ExtractedPage(page_number=1, text=path.read_text(encoding="utf-8"), ocr=False, ocr_confidence=None, ocr_engine=None, char_count=...)]`.
3. Update the `accept=".pdf,.docx,.png,.jpg,.jpeg,.md"` attribute on the `<input type="file">` in [`frontend/src/pages/DocumentsManagePage.tsx`](../frontend/src/pages/DocumentsManagePage.tsx).
