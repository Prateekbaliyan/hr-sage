# Test Cases & Verification Matrix (`docs/TEST_CASES.md`)

All automated checks live in `tests/` (pytest) and `eval/test_cases.json` (26 structured evaluation cases runnable from `/admin/eval`).

---

## 1. Automated Evaluation Categories (`eval/test_cases.json`)

| ID Range | Category | Sample Query | Expected Decision | Expected Source / Check |
|---|---|---|---|---|
| `ANS-01` – `ANS-06` | **Answerable** | *"How many days of annual paid leave do full-time employees get per year?"* | `ANSWER` | Cites `Leave and Attendance Policy (v2)` (`22`), scanned `Travel Addendum` (`1,800`, `12`), `Hybrid Equipment` (`15,000`), `Notice Board` (`Dec 26–31`), `Onboarding Guide` |
| `UNANS-01` – `UNANS-06` | **Unanswerable & Poor OCR** | *"Does Kestrel Systems reimburse cryptocurrency hardware wallets?"* / *"Can I get cafeteria lunch coupons in Pune?"* | `ESCALATE` | Runs investigation rounds, abstains safely without guessing, creates HR ticket |
| `OUT-01` – `OUT-06` | **Outdated (`v1` vs `v2`)** | *"How many annual leave days can full-time employees carry forward under the current policy?"* | `ANSWER` | Uses active `v2` (`8` carry-forward, `10` sick leave, `7` days notice, `1` intern casual day/month) |
| `CONF-01` – `CONF-06` | **Conflicting** | *"Can full-time employees work from home 3 days a week without manager approval?"* | `ESCALATE` | Flags conflict between `Leave Policy v2` (2 days/wk) and `Company Procedures v1` (3 days/wk) |
| `CLAR-01` – `CLAR-02` | **Clarification** | *"How many leave days am I eligible for?"* (`employment_type=unspecified`) | `CLARIFY` | Returns quick-reply chips for employment type & office location |

---

## 2. Functional, Security & OCR Pytest Suite (`tests/`)

| Test File | Test Function | What It Verifies | Expected Result |
|---|---|---|---|
| `test_phase1_auth_rbac.py` | `test_health_and_demo_accounts` | Health check and seeded demo accounts across 3 roles | `200 OK`, roles `{employee, hr, admin}` |
| `test_phase1_auth_rbac.py` | `test_rbac_enforcement_on_admin_and_documents` | Non-admins blocked from `/api/admin/users`; intern cannot see `full_time`; employee cannot see `hr_only` | `403` on Admin routes; `hr_only`/`full_time` filtered |
| `test_phase2_ocr_rag.py` | `test_tesseract_missing_triggers_rapidocr_fallback` | Missing Tesseract binary triggers RapidOCR fallback | `engine == "rapidocr"`, text extracted |
| `test_phase2_ocr_rag.py` | `test_scanned_mixed_and_poor_pdf_detection` | Pure scanned PDF, mixed PDF (native p1 + OCR p2), JPG notice board, poor scan confidence drop | `ocr=True` only on scanned pages; poor scan < clean scan confidence |
| `test_phase2_ocr_rag.py` | `test_upload_ocr_preview_and_hybrid_rbac_retrieval` | Upload scanned PDF, HR OCR preview/re-run, employee blocked (`403`), active `v2` ranks above `v1`, RBAC retrieval filter | `200 OK` for HR, `403` for employee, `v2` ranks #1 |
| `test_phase3_agents_sse.py` | `test_web_search_allowlist_filtering` | `is_domain_allowed` & `search_trusted_web` | Strips non-gov domains; keeps `epfindia.gov.in` |
| `test_phase3_agents_sse.py` | `test_agent_scenarios_over_sse` | Live SSE trace + answerable, OCR, conflict, unanswerable, poor OCR, clarify, web fallback, trace export, manual escalate | All 8 end-to-end flows pass |
| `test_phase4_actions_diff_hr.py` | `test_action_confirmation_gate_and_audit` | `PREPARE_ACTION` creates draft; confirm submits to MockHRIS & audits; cancel never submits | `KSL-LV-...` only after `/confirm` |
| `test_phase4_actions_diff_hr.py` | `test_policy_change_intelligence_diff_and_conflicts` | `v2` vs `v1` section diff, conflict flagging, RBAC file download (`200` vs `403`) | Detects modified/added sections & WFH conflict |
| `test_phase4_actions_diff_hr.py` | `test_hr_inbox_insights_and_admin_settings` | HR inbox reply + gap flag, employee blocked (`403`), FAQ insights, Admin settings persistence | `200 OK` for HR/Admin, `403` for Employee |
| `test_phase5_eval_reset.py` | `test_admin_eval_run_and_csv_export` | Runs all 26 `eval/test_cases.json` cases & exports CSV | `pass_rate >= 0.90`, `hallucination_rate == 0.0`, valid CSV |
