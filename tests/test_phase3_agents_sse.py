"""Phase 3 tests: LangGraph agents, verification, conflicts, OCR trust, allowlist web search, and SSE."""

import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from fastapi.testclient import TestClient
from app.main import app
from app.tools.web_search import is_domain_allowed, search_trusted_web


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def _parse_sse_stream(raw_text: str) -> tuple[list[dict], dict]:
    trace_steps: list[dict] = []
    complete_payload: dict = {}
    for block in raw_text.strip().split("\n\n"):
        ev = ""
        data = ""
        for line in block.splitlines():
            if line.startswith("event:"):
                ev = line[6:].strip()
            elif line.startswith("data:"):
                data += line[5:].strip()
        if not data:
            continue
        parsed = json.loads(data)
        if ev == "trace_step":
            trace_steps.append(parsed)
        elif ev == "complete":
            complete_payload = parsed
    return trace_steps, complete_payload


def _ask_via_sse(client: TestClient, token: str, conv_id: int, question: str, override: dict | None = None):
    res = client.post(
        f"/api/chat/conversations/{conv_id}/stream",
        headers={"Authorization": f"Bearer {token}"},
        json={"question": question, "context_override": override},
    )
    assert res.status_code == 200, res.text
    return _parse_sse_stream(res.text)


def test_web_search_allowlist_filtering(monkeypatch) -> None:
    """Only allowlisted official domains survive filtering."""
    allowlist = ["epfindia.gov.in", "labour.gov.in"]
    assert is_domain_allowed("https://www.epfindia.gov.in/site_en/For_Employees.php", allowlist) is True
    assert is_domain_allowed("https://labour.gov.in/acts", allowlist) is True
    assert is_domain_allowed("https://random-hr-blog.com/epf-rules", allowlist) is False

    class FakeDDGS:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def text(self, query, max_results=10):
            return [
                {
                    "title": "Unapproved Blog",
                    "href": "https://random-hr-blog.com/epf",
                    "body": "Should be stripped",
                },
                {
                    "title": "EPFO Contribution Rules",
                    "href": "https://www.epfindia.gov.in/site_en/FAQ.php",
                    "body": "Employer and employee contribute 12% of wages subject to statutory wage ceiling.",
                },
            ]

    monkeypatch.setattr("app.tools.web_search.DDGS", FakeDDGS)
    results = search_trusted_web("EPF employer contribution", allowlist=allowlist)
    assert len(results) == 1
    assert results[0]["domain"] == "www.epfindia.gov.in"
    assert results[0]["source_type"] == "External"


def test_agent_scenarios_over_sse(monkeypatch) -> None:
    """Verify answerable, OCR, conflict, unanswerable, clarify, web fallback, and manual escalation."""
    # Mock DDGS so web fallback test is deterministic offline
    class FakeDDGS:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def text(self, query, max_results=10):
            return [
                {
                    "title": "EPFO Statutory Contribution",
                    "href": "https://www.epfindia.gov.in/site_en/FAQ.php",
                    "body": "Under EPFO rules, statutory wage ceiling is Rs. 15,000/month with 12% employer/employee split.",
                }
            ]

    monkeypatch.setattr("app.tools.web_search.DDGS", FakeDDGS)

    with TestClient(app) as client:
        emp_token = _login(client, "aarav.employee@kestrel.demo", "DemoUser@2026")
        hr_token = _login(client, "meera.hr@kestrel.demo", "DemoHr@2026")

        client.post("/api/documents/index-pending", headers={"Authorization": f"Bearer {hr_token}"})

        conv_res = client.post(
            "/api/chat/conversations",
            headers={"Authorization": f"Bearer {emp_token}"},
            json={"title": "Phase 3 E2E"},
        )
        assert conv_res.status_code == 200
        conv_id = conv_res.json()["id"]

        # 1. Answerable active policy
        steps1, done1 = _ask_via_sse(
            client, emp_token, conv_id, "How many days of annual paid leave do full-time employees get?"
        )
        assert len(steps1) >= 4
        msg1 = done1["message"]
        assert msg1["decision"] == "ANSWER"
        assert "22" in msg1["content"]
        assert len(msg1["citations_json"]) >= 1
        assert msg1["citations_json"][0]["version"] == "v2"

        # 2. Scanned OCR policy citation
        _, done2 = _ask_via_sse(
            client, emp_token, conv_id, "What is the airport cab reimbursement cap?"
        )
        msg2 = done2["message"]
        assert msg2["decision"] == "ANSWER"
        assert any(c["ocr"] is True for c in msg2["citations_json"])

        # 3. Conflicting policy clauses -> ESCALATE
        _, done3 = _ask_via_sse(
            client,
            emp_token,
            conv_id,
            "Can full-time employees work from home 3 days a week from Delhi without manager approval?",
        )
        assert done3["message"]["decision"] == "ESCALATE"
        assert done3["escalated_ticket_id"] is not None

        # 4. Unanswerable topic -> autonomous investigation -> safe ESCALATE
        steps4, done4 = _ask_via_sse(
            client,
            emp_token,
            conv_id,
            "Does Kestrel Systems reimburse cryptocurrency hardware wallets?",
        )
        assert done4["message"]["decision"] == "ESCALATE"
        assert any(s.get("decision") == "INVESTIGATE" for s in steps4)

        # 5. Poor-quality OCR scan -> must NOT give confident ANSWER
        _, done5 = _ask_via_sse(
            client, emp_token, conv_id, "Can I get cafeteria lunch coupons in Pune?"
        )
        assert done5["message"]["decision"] == "ESCALATE"

        # 6. Clarification when context is unspecified
        _, done6 = _ask_via_sse(
            client,
            emp_token,
            conv_id,
            "How many leave days am I eligible for?",
            override={"employment_type": "unspecified", "location": "Pune"},
        )
        assert done6["message"]["decision"] == "CLARIFY"
        assert len(done6["message"]["clarify_options_json"]) >= 2

        # 7. Statutory web search fallback (allowlisted EPFO domain)
        steps7, done7 = _ask_via_sse(
            client,
            emp_token,
            conv_id,
            "What is the current statutory EPF wage ceiling and employer contribution under EPFO rules?",
        )
        assert any(s.get("decision") == "WEB_SEARCH" for s in steps7)
        assert done7["message"]["decision"] == "ANSWER"
        assert any(c["source_type"] == "External" for c in done7["message"]["citations_json"])

        # 8. Trace JSON export + manual Escalate to HR button
        trace_res = client.get(
            f"/api/chat/messages/{msg1['id']}/trace",
            headers={"Authorization": f"Bearer {emp_token}"},
        )
        assert trace_res.status_code == 200
        assert len(trace_res.json()["trace"]["steps"]) >= 4

        esc_res = client.post(
            "/api/tickets/escalate",
            headers={"Authorization": f"Bearer {emp_token}"},
            json={"message_id": msg1["id"], "note": "Need manager exception"},
        )
        assert esc_res.status_code == 200
        assert esc_res.json()["status"] == "open"
