"""Phase 4 tests: HR Action Autopilot, Policy Change Intelligence diff, HR Inbox, FAQ Insights, and Admin."""

import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from fastapi.testclient import TestClient
from app.main import app


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def _parse_complete(raw_text: str) -> dict:
    for block in raw_text.strip().split("\n\n"):
        ev = ""
        data = ""
        for line in block.splitlines():
            if line.startswith("event:"):
                ev = line[6:].strip()
            elif line.startswith("data:"):
                data += line[5:].strip()
        if ev == "complete" and data:
            return json.loads(data)
    return {}


def test_action_confirmation_gate_and_audit() -> None:
    """Draft actions are never submitted until explicit user confirmation."""
    with TestClient(app) as client:
        emp_token = _login(client, "aarav.employee@kestrel.demo", "DemoUser@2026")
        admin_token = _login(client, "rohan.admin@kestrel.demo", "DemoAdmin@2026")
        hr_token = _login(client, "meera.hr@kestrel.demo", "DemoHr@2026")

        client.post("/api/documents/index-pending", headers={"Authorization": f"Bearer {hr_token}"})

        conv = client.post(
            "/api/chat/conversations",
            headers={"Authorization": f"Bearer {emp_token}"},
            json={"title": "Leave Action"},
        ).json()

        stream_res = client.post(
            f"/api/chat/conversations/{conv['id']}/stream",
            headers={"Authorization": f"Bearer {emp_token}"},
            json={"question": "Apply for 2 days of annual leave starting 2026-04-20"},
        )
        assert stream_res.status_code == 200
        done = _parse_complete(stream_res.text)
        assert done["message"]["decision"] == "PREPARE_ACTION"
        draft = done["action_draft"]
        assert draft is not None
        assert draft["status"] == "draft"

        # Confirm draft -> calls MockHRISProvider and logs audit
        conf_res = client.post(
            f"/api/actions/{draft['id']}/confirm",
            headers={"Authorization": f"Bearer {emp_token}"},
        )
        assert conf_res.status_code == 200, conf_res.text
        confirmed = conf_res.json()
        assert confirmed["status"] == "confirmed"
        assert confirmed["external_ref_id"].startswith("KSL-LV-")

        # Audit log contains action_confirmed
        audit_res = client.get(
            "/api/admin/audit?action=action_confirmed",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert audit_res.status_code == 200
        assert any(row["target_id"] == str(draft["id"]) for row in audit_res.json())

        # Cancel path
        draft2 = client.post(
            "/api/actions/draft",
            headers={"Authorization": f"Bearer {emp_token}"},
            json={"action_type": "hr_ticket", "payload": {"subject": "Test", "details": "Cancel me"}},
        ).json()
        cancel_res = client.post(
            f"/api/actions/{draft2['id']}/cancel",
            headers={"Authorization": f"Bearer {emp_token}"},
        )
        assert cancel_res.status_code == 200
        assert cancel_res.json()["status"] == "cancelled"
        assert cancel_res.json()["external_ref_id"] is None


def test_policy_change_intelligence_diff_and_conflicts() -> None:
    """Compare Leave Policy v2 vs v1 and detect cross-document WFH conflict."""
    with TestClient(app) as client:
        hr_token = _login(client, "meera.hr@kestrel.demo", "DemoHr@2026")
        docs = client.get("/api/documents", headers={"Authorization": f"Bearer {hr_token}"}).json()
        leave_doc = next(d for d in docs if d["title"] == "Leave and Attendance Policy")
        v2 = next(v for v in leave_doc["versions"] if v["version_label"] == "v2")

        diff_res = client.get(
            f"/api/documents/versions/{v2['id']}/diff",
            headers={"Authorization": f"Bearer {hr_token}"},
        )
        assert diff_res.status_code == 200, diff_res.text
        diff = diff_res.json()
        assert diff["has_previous_version"] is True
        assert diff["counts"]["modified"] >= 2
        assert diff["counts"]["added"] >= 1
        assert len(diff["flagged_conflicts"]) >= 1

        # RBAC-protected file download check
        emp_token = _login(client, "aarav.employee@kestrel.demo", "DemoUser@2026")
        dl_ok = client.get(
            f"/api/documents/versions/{v2['id']}/download",
            headers={"Authorization": f"Bearer {emp_token}"},
        )
        assert dl_ok.status_code == 200
        assert dl_ok.content.startswith(b"%PDF")

        hr_only_doc = next(d for d in docs if d["access_level"] == "hr_only")
        hr_ver_id = hr_only_doc["versions"][0]["id"]
        dl_blocked = client.get(
            f"/api/documents/versions/{hr_ver_id}/download",
            headers={"Authorization": f"Bearer {emp_token}"},
        )
        assert dl_blocked.status_code == 403


def test_hr_inbox_insights_and_admin_settings() -> None:
    """Verify HR inbox reply/flag-gap, FAQ insights RBAC, and Admin settings persistence."""
    with TestClient(app) as client:
        emp_token = _login(client, "aarav.employee@kestrel.demo", "DemoUser@2026")
        hr_token = _login(client, "meera.hr@kestrel.demo", "DemoHr@2026")
        admin_token = _login(client, "rohan.admin@kestrel.demo", "DemoAdmin@2026")

        # Employee blocked from HR inbox and FAQ insights
        assert client.get("/api/tickets/inbox", headers={"Authorization": f"Bearer {emp_token}"}).status_code == 403
        assert client.get("/api/insights/summary", headers={"Authorization": f"Bearer {emp_token}"}).status_code == 403

        inbox = client.get("/api/tickets/inbox", headers={"Authorization": f"Bearer {hr_token}"}).json()
        assert len(inbox) >= 1
        tid = inbox[0]["id"]

        reply_res = client.post(
            f"/api/tickets/{tid}/reply",
            headers={"Authorization": f"Bearer {hr_token}"},
            json={"reply": "HR confirmed: please follow Leave Policy v2.", "flag_policy_gap": True},
        )
        assert reply_res.status_code == 200
        assert reply_res.json()["status"] == "answered"
        assert reply_res.json()["flagged_policy_gap"] is True

        insights = client.get("/api/insights/summary", headers={"Authorization": f"Bearer {hr_token}"}).json()
        assert insights["total_queries"] >= 1
        assert len(insights["suggested_policy_gaps"]) >= 1

        # Admin settings round-trip
        cur_settings = client.get("/api/admin/settings", headers={"Authorization": f"Bearer {admin_token}"}).json()
        cur_settings["ocr_dpi"] = 300
        upd = client.put(
            "/api/admin/settings",
            headers={"Authorization": f"Bearer {admin_token}"},
            json=cur_settings,
        )
        assert upd.status_code == 200
        assert upd.json()["ocr_dpi"] == 300
