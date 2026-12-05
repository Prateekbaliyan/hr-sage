"""Phase 5 tests: built-in evaluation suite runner and CSV export."""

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


def test_admin_eval_run_and_csv_export() -> None:
    """Verify Admin can run eval/test_cases.json, get metrics, and export CSV (Employee blocked)."""
    with TestClient(app) as client:
        emp_token = _login(client, "aarav.employee@kestrel.demo", "DemoUser@2026")
        admin_token = _login(client, "rohan.admin@kestrel.demo", "DemoAdmin@2026")

        # Employee blocked from eval endpoints
        assert (
            client.post("/api/admin/eval/run", headers={"Authorization": f"Bearer {emp_token}"}).status_code
            == 403
        )

        res = client.post(
            "/api/admin/eval/run",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert res.status_code == 200, res.text
        report = res.json()
        assert report["total_cases"] >= 24
        assert report["pass_rate"] >= 0.85, f"Low pass rate: {report}"
        assert report["metrics"]["hallucination_rate"] == 0.0
        assert report["metrics"]["correct_abstain_rate"] == 1.0

        csv_res = client.get(
            "/api/admin/eval/export.csv",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert csv_res.status_code == 200
        assert "ID,Category,Question,Expected Decision" in csv_res.text
        assert "ANS-01" in csv_res.text
