# HR SAGE — Enterprise HR Copilot (Agentic RAG Assistant)

Demo link - https://drive.google.com/file/d/15svkjnPwce9Vnry6ChprDfifRLp-rbeR/view?usp=sharing

Document link - https://docs.google.com/document/d/12YTEtDS_XR1EIWuGfkTZ8VER_YaRVT0X/edit?usp=sharing&ouid=112016306294317278731&rtpof=true&sd=true

HR SAGE is a policy-aware Agentic RAG assistant built for **Kestrel Systems Pvt. Ltd.** (synthetic demonstration data). Unlike conventional chatbots that guess when policy information is missing, outdated, or contradictory, HR SAGE retrieves evidence via hybrid search (including OCR for scanned PDFs and images), verifies sufficiency, freshness, OCR confidence, and cross-document conflicts, and chooses whether to **Answer**, **Clarify**, **Investigate**, **Web Search** (allowlisted official portals only), **Prepare an HR Action** (confirmation-gated), or **Escalate to HR**.

> **Limitation:** The assistant supports HR decisions. It does not replace HR approval or legal interpretation. All documents, employee records, and HRIS submissions in this project use synthetic data and mock HR actions.

---

## Key Capabilities & Novelty Features
1. **Evidence Passport:** Every answer links inline citations to a slide-out passport displaying document name, version, section, page, effective date, sufficiency score, `Internal` vs `External` badge, `SCANNED · OCR` confidence badge, and a marker-highlighted supporting sentence.
2. **Policy Change Intelligence:** Uploading or viewing a policy version generates a section-by-section redline diff (`added`, `modified`, `removed`, `unchanged`), plain-language summary, and cross-document conflict warnings.
3. **Autonomous Investigation:** When initial retrieval is insufficient (`< 0.65`), the Agent Manager triggers up to 2 reformulated cross-domain/historical search rounds before deciding.
4. **HR Action Autopilot:** Prepares pre-filled **Leave Request**, **HR Ticket**, or **Onboarding Checklist** drafts from the conversation and `data/employees.json`, strictly gated behind explicit user confirmation before calling `MockHRISProvider` and logging to `AuditLog`.
5. **Smart Clarification & Safe Fallback:** Detects missing context (`employment_type`, `location`) and offers inline quick-reply chips; abstains and escalates unclear, low-OCR, or conflicting cases to HR as a `Ticket`.
6. **HR FAQ Insights:** Aggregates anonymized `QueryLog` entries (stored without `user_id`) and HR-flagged tickets into topic bar charts, question clusters, and suggested policy gaps.
7. **Automatic Per-Page OCR (`backend/app/ingestion/ocr.py`):** Extracts native text first and runs OCR (`pytesseract` default, `rapidocr` automatic fallback) only on pages with `< 50` characters, tracking per-page confidence and lowering trust on poor-quality scans.

---

## Demo Accounts (Synthetic Data)

| Role | Name | Email | Password | Profile |
|---|---|---|---|---|
| **Employee** | Aarav Mehta | `aarav.employee@kestrel.demo` | `DemoUser@2026` | Full-Time · Pune |
| **Employee** | Diya Sharma | `diya.intern@kestrel.demo` | `DemoUser@2026` | Intern · Delhi |
| **HR** | Meera Nair | `meera.hr@kestrel.demo` | `DemoHr@2026` | People Operations · Pune |
| **Admin** | Rohan Kulkarni | `rohan.admin@kestrel.demo` | `DemoAdmin@2026` | System Admin · Bengaluru |

Quick-pick chips for all 4 accounts appear on the Login page.

---

## Setup & Running

### 1. Environment Variables
Copy `.env.example` to `.env` and add your Groq or Gemini API key (never commit `.env`):
```bash
cp .env.example .env
```
Key variables:
- `LLM_PROVIDER`: `groq` or `gemini`
- `GROQ_API_KEY` / `GROQ_MODEL` (`llama-3.3-70b-versatile`)
- `GEMINI_API_KEY` / `GEMINI_MODEL` (`gemini-2.0-flash`)
- `TRUSTED_DOMAINS`: comma-separated official domains (`labour.gov.in,epfindia.gov.in,incometaxindia.gov.in,esic.gov.in,india.gov.in`)
- `SUFFICIENCY_THRESHOLD` (`0.65`), `MAX_INVESTIGATION_ROUNDS` (`2`)
- `OCR_MIN_CHARS_PER_PAGE` (`50`), `OCR_DPI` (`300`), `OCR_LANGUAGE` (`eng`), `OCR_LOW_CONFIDENCE_THRESHOLD` (`70`)

*(Note: If no LLM API key is configured, HR SAGE still runs using its deterministic verification and extractive synthesis fallback.)*

### 2. Run With Docker
The backend image automatically installs `tesseract-ocr` (`eng` and `hin`), generates sample docs, and starts FastAPI; the frontend image serves the React app via Nginx and proxies `/api/` with SSE buffering disabled.
```bash
docker compose up --build
```
Open **http://localhost:5173** (API at **http://localhost:8000/docs**).

### 3. Run Without Docker (Local Python + Node)
```bash
# 1. Create and activate Python venv, then install backend deps
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
pip install --prefer-binary -r backend\requirements.txt

# 2. Generate synthetic sample HR documents and seed/index the database
python scripts\reset_demo.py

# 3. Start Backend (from repo root)
uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000

# 4. In a second terminal, install and start Frontend
npm install --prefix frontend
npm run dev --prefix frontend
```
Open **http://localhost:5173**.

### 4. Reset Demo Workspace
To wipe `data/hr_sage.db`, Chroma vectors, BM25 chunks, and uploads, then regenerate and re-index all sample policies:
```bash
python scripts/reset_demo.py
```

---

## Demo Script (10 Questions Covering All Scenarios & Novelty Features)

Log in as **Aarav Mehta** (`aarav.employee@kestrel.demo`) on **Chat Desk** unless noted otherwise:

1. **Answerable (Active v2 Policy):**
   *"How many days of annual paid leave do full-time employees get?"*
   → Answers `22 working days` citing `Leave and Attendance Policy (v2)`, opens Evidence Passport with mustard marker highlight.
2. **Scanned PDF via OCR (Evidence Passport OCR Badge):**
   *"What is the airport cab reimbursement cap?"*
   → Cites `Travel Reimbursement Addendum (Scanned)` with `SCANNED · OCR` confidence badge.
3. **Mixed PDF (Native Page 1 + Scanned Page 2) & RBAC Check:**
   *"What is the ergonomic chair and external monitor reimbursement limit?"*
   → As Aarav (Full-Time), answers `Rs. 15,000` from scanned Page 2. Switch to **Diya (Intern)** and ask the same: RBAC blocks `full_time`-only access!
4. **JPG Notice Board Image via OCR:**
   *"When is the 2026 annual year-end office shutdown?"*
   → Cites `Annual Office Shutdown Notice Board Circular` (`Notice_Board_Circular.jpg`).
5. **Poor-Quality Scan Safe Gating:**
   *"Can I get cafeteria lunch coupons in Pune?"*
   → Low OCR confidence (`< 70%`) prevents a confident answer and escalates safely to HR.
6. **Outdated Version Handling (`v1` vs `v2`):**
   *"What was the annual leave entitlement in the old v1 policy compared to current?"*
   → Prioritizes active `v2` (`22 days`) while noting superseded `v1` (`18 days`).
7. **Conflicting Clauses Detection:**
   *"Can I work from home 3 days a week from Delhi without manager approval?"*
   → Flags contradiction between `Leave and Attendance Policy v2` (`2 days/week`, Pune/Bengaluru, manager approval) and `Company Procedures v1` (`3 days/week`, all offices, no prior approval), then escalates.
8. **Autonomous Investigation + Safe Abstention:**
   *"Does Kestrel Systems reimburse cryptocurrency hardware wallets?"*
   → Watch the live trace run `INVESTIGATE` rounds before abstaining and creating an HR ticket.
9. **Smart Clarification (Missing Context):**
   Set the **Context Chips** dropdown to `Unspecified (test clarify)` and ask: *"How many leave days am I eligible for?"*
   → Replies with quick-reply chips (`I am Full-Time in Pune`, `I am an Intern in Delhi`, etc.).
10. **External Web Fallback + HR Action Autopilot:**
    - Ask: *"What is the current statutory EPF employer contribution under EPFO rules?"* → Returns `EXTERNAL SOURCE` (`epfindia.gov.in`) noting company policy takes priority.
    - Ask: *"Apply for 2 days of annual leave starting 2026-04-20"* → Displays an editable **Action Draft Card**; click **Confirm & Submit (Mock HRIS)** and verify the `KSL-LV-...` reference in **My Requests** and **Audit Log**.

Then switch to **Meera Nair (HR)** to demo **Escalation Inbox**, **FAQ Insights**, and **Policy Upload & Change Diff**, and **Rohan Kulkarni (Admin)** for **Documents & OCR**, **Users**, **Audit Log**, **Settings**, and **Evaluation** (`Export CSV`).

---

## Deployment Notes
- **Backend Hosting:** Deploy `backend/Dockerfile` to any container host (Render, Railway, Fly.io, AWS ECS) with a persistent disk mounted at `/app/data` for SQLite + Chroma + uploads, and environment secrets injected via platform config.
- **Frontend Hosting:** Build `frontend/dist` (`npm run build`) for Vercel/Netlify/Cloudflare Pages with `VITE_API_BASE_URL` pointing to the backend URL, or serve both together via `docker-compose.yml` + Nginx.
