"""Phase 1 tests: authentication, RBAC enforcement, and synthetic sample document generation."""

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


def test_health_and_demo_accounts() -> None:
    with TestClient(app) as client:
        res = client.get("/api/health")
        assert res.status_code == 200
        assert res.json()["status"] == "ok"

        demo = client.get("/api/auth/demo-accounts")
        assert demo.status_code == 200
        roles = {item["role"] for item in demo.json()}
        assert roles == {"employee", "hr", "admin"}


def test_rbac_enforcement_on_admin_and_documents() -> None:
    with TestClient(app) as client:
        emp_ft_token = _login(client, "aarav.employee@kestrel.demo", "DemoUser@2026")
        emp_intern_token = _login(client, "diya.intern@kestrel.demo", "DemoUser@2026")
        hr_token = _login(client, "meera.hr@kestrel.demo", "DemoHr@2026")
        admin_token = _login(client, "rohan.admin@kestrel.demo", "DemoAdmin@2026")

        # Employee & HR must be blocked from Admin endpoints (backend RBAC)
        assert client.get("/api/admin/users", headers={"Authorization": f"Bearer {emp_ft_token}"}).status_code == 403
        assert client.get("/api/admin/users", headers={"Authorization": f"Bearer {hr_token}"}).status_code == 403
        assert client.get("/api/admin/users", headers={"Authorization": f"Bearer {admin_token}"}).status_code == 200

        # Full-time employee must NOT see hr_only doc
        ft_docs = client.get("/api/documents", headers={"Authorization": f"Bearer {emp_ft_token}"}).json()
        ft_access = {d["access_level"] for d in ft_docs}
        assert "hr_only" not in ft_access
        assert "full_time" in ft_access

        # Intern must NOT see full_time or hr_only docs
        intern_docs = client.get("/api/documents", headers={"Authorization": f"Bearer {emp_intern_token}"}).json()
        intern_access = {d["access_level"] for d in intern_docs}
        assert "hr_only" not in intern_access
        assert "full_time" not in intern_access

        # HR must see hr_only doc
        hr_docs = client.get("/api/documents", headers={"Authorization": f"Bearer {hr_token}"}).json()
        hr_access = {d["access_level"] for d in hr_docs}
        assert "hr_only" in hr_access
