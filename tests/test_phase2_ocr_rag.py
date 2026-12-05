"""Phase 2 tests: per-page OCR detection, RapidOCR fallback, mixed PDF, upload, and hybrid RBAC retrieval."""

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
from app.ingestion.ocr import run_ocr_on_image
from app.ingestion.parser import parse_document_pages
from app.main import app


def _login(client: TestClient, email: str, password: str) -> str:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def test_tesseract_missing_triggers_rapidocr_fallback(monkeypatch) -> None:
    """When Tesseract binary is missing, run_ocr_on_image automatically uses RapidOCR."""
    monkeypatch.setattr("app.ingestion.ocr.is_tesseract_available", lambda: False)
    img = Image.new("RGB", (520, 120), (248, 245, 238))
    draw = ImageDraw.Draw(img)
    draw.text((24, 42), "Kestrel Systems Leave Policy 2026", fill=(20, 20, 20))

    res = run_ocr_on_image(img, language="eng")
    assert res.engine == "rapidocr"
    assert res.confidence > 0
    assert "kestrel" in res.text.lower() or "leave" in res.text.lower()


def test_scanned_mixed_and_poor_pdf_detection() -> None:
    """Verify pure scanned PDF, mixed PDF (native p1 + OCR p2), JPG, and poor-quality scan."""
    sample_dir = ROOT / "data" / "sample_docs"

    # 1. Pure scanned PDF -> all pages OCR'd
    scanned_pages = parse_document_pages(sample_dir / "Travel_Reimbursement_Addendum_SCANNED.pdf")
    assert len(scanned_pages) >= 1
    assert all(p.ocr is True for p in scanned_pages)
    joined_scanned = " ".join(p.text.lower() for p in scanned_pages)
    assert "airport" in joined_scanned or "1,800" in joined_scanned or "1800" in joined_scanned

    # 2. Mixed PDF -> page 1 native text (ocr=False), page 2 scanned (ocr=True)
    mixed_pages = parse_document_pages(sample_dir / "Hybrid_Policy_Mixed_Scan.pdf")
    assert len(mixed_pages) == 2
    assert mixed_pages[0].ocr is False
    assert mixed_pages[1].ocr is True
    assert "ergonomic" in mixed_pages[1].text.lower() or "15,000" in mixed_pages[1].text

    # 3. JPG Notice Board
    jpg_pages = parse_document_pages(sample_dir / "Notice_Board_Circular.jpg")
    assert len(jpg_pages) == 1
    assert jpg_pages[0].ocr is True
    assert "shutdown" in jpg_pages[0].text.lower() or "december" in jpg_pages[0].text.lower()

    # 4. Poor-quality scan -> lower confidence than clean scan
    poor_pages = parse_document_pages(sample_dir / "Old_Cafeteria_Subsidy_POOR_SCAN.pdf")
    assert len(poor_pages) == 1
    assert poor_pages[0].ocr is True
    clean_conf = scanned_pages[0].ocr_confidence or 0.0
    poor_conf = poor_pages[0].ocr_confidence or 0.0
    assert poor_conf < clean_conf


def test_upload_ocr_preview_and_hybrid_rbac_retrieval() -> None:
    """Verify indexing, scanned upload, OCR preview/rerun, active-version ranking, and RBAC."""
    with TestClient(app) as client:
        emp_token = _login(client, "aarav.employee@kestrel.demo", "DemoUser@2026")
        intern_token = _login(client, "diya.intern@kestrel.demo", "DemoUser@2026")
        hr_token = _login(client, "meera.hr@kestrel.demo", "DemoHr@2026")

        # Index all seeded sample documents
        idx_res = client.post(
            "/api/documents/index-pending",
            headers={"Authorization": f"Bearer {hr_token}"},
        )
        assert idx_res.status_code == 200, idx_res.text

        # Search for scanned addendum content as Full-Time employee
        dbg = client.post(
            "/api/debug/retrieve",
            headers={"Authorization": f"Bearer {emp_token}"},
            json={"query": "airport cab reimbursement cap", "top_k": 5},
        )
        assert dbg.status_code == 200, dbg.text
        hits = dbg.json()["hits"]
        assert len(hits) > 0
        assert any(h["metadata"]["ocr"] is True for h in hits)

        # RBAC: employee must NOT retrieve hr_only calibration policy
        emp_hr_only = client.post(
            "/api/debug/retrieve",
            headers={"Authorization": f"Bearer {emp_token}"},
            json={"query": "retention bonus calibration bands 12%", "top_k": 5},
        ).json()["hits"]
        assert all(h["metadata"]["access_level"] != "hr_only" for h in emp_hr_only)

        # RBAC: HR CAN retrieve hr_only calibration policy
        hr_only_hits = client.post(
            "/api/debug/retrieve",
            headers={"Authorization": f"Bearer {hr_token}"},
            json={"query": "retention bonus calibration bands 12%", "top_k": 5},
        ).json()["hits"]
        assert any(h["metadata"]["access_level"] == "hr_only" for h in hr_only_hits)

        # RBAC: Intern must NOT retrieve full_time-only ergonomic chair stipend
        intern_hits = client.post(
            "/api/debug/retrieve",
            headers={"Authorization": f"Bearer {intern_token}"},
            json={"query": "ergonomic chair 15000 monitor", "top_k": 5},
        ).json()["hits"]
        assert all(h["metadata"]["access_level"] != "full_time" for h in intern_hits)

        # Active v2 Leave policy should rank above superseded v1 when include_superseded=True
        leave_hits = client.post(
            "/api/debug/retrieve",
            headers={"Authorization": f"Bearer {emp_token}"},
            json={"query": "annual paid leave days calendar year", "include_superseded": True, "top_k": 5},
        ).json()["hits"]
        assert len(leave_hits) > 0
        assert leave_hits[0]["metadata"]["version"] == "v2"

        # Upload a scanned PDF as HR and verify OCR preview + employee blocked from preview
        scanned_pdf = ROOT / "data" / "sample_docs" / "Travel_Reimbursement_Addendum_SCANNED.pdf"
        with scanned_pdf.open("rb") as f:
            up_res = client.post(
                "/api/documents/upload",
                headers={"Authorization": f"Bearer {hr_token}"},
                data={
                    "title": "Uploaded Travel Scan Check",
                    "domain": "benefits_reimbursement",
                    "version_label": "v1",
                    "effective_date": "2026-04-01",
                    "access_level": "all",
                    "supersede_previous": "true",
                },
                files={"file": ("travel_scan.pdf", f, "application/pdf")},
            )
        assert up_res.status_code == 200, up_res.text
        up_json = up_res.json()
        assert up_json["has_ocr"] is True
        assert up_json["avg_ocr_confidence"] is not None
        ver_id = up_json["version_id"]

        # Employee blocked from OCR preview
        assert (
            client.get(
                f"/api/documents/versions/{ver_id}/ocr-preview",
                headers={"Authorization": f"Bearer {emp_token}"},
            ).status_code
            == 403
        )

        # HR can preview and re-run OCR
        preview_res = client.get(
            f"/api/documents/versions/{ver_id}/ocr-preview",
            headers={"Authorization": f"Bearer {hr_token}"},
        )
        assert preview_res.status_code == 200
        assert preview_res.json()["pages"][0]["ocr"] is True

        rerun_res = client.post(
            f"/api/documents/versions/{ver_id}/rerun-ocr",
            headers={"Authorization": f"Bearer {hr_token}"},
            json={"ocr_dpi": 240, "ocr_language": "eng", "min_chars_per_page": 50},
        )
        assert rerun_res.status_code == 200
        assert rerun_res.json()["pages"][0]["ocr"] is True
