"""Measure process RSS memory across startup, model load, full indexing, and OCR upload."""

from io import BytesIO
import json
import logging
from pathlib import Path
import sys
import pymupdf
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")


def _build_scanned_pdf_bytes() -> bytes:
    """Create a 1-page scanned PDF (image-only, 0 native text chars) to trigger OCR."""
    img = Image.new("RGB", (1000, 380), "white")
    draw = ImageDraw.Draw(img)
    draw.text(
        (40, 60),
        "KESTREL SYSTEMS HR MEMORY PROBE POLICY\n"
        "Section 1 - Scanned OCR Verification\n"
        "Employees travelling after 21:00 may claim up to Rs. 1,200 cab reimbursement.",
        fill="black",
    )
    img_buf = BytesIO()
    img.save(img_buf, format="PNG")

    pdf = pymupdf.open()
    page = pdf.new_page(width=612, height=400)
    page.insert_image(pymupdf.Rect(20, 20, 592, 260), stream=img_buf.getvalue())
    out = pdf.tobytes()
    pdf.close()
    return out


def main() -> None:
    from fastapi.testclient import TestClient
    from app.database import SessionLocal
    from app.ingestion.pipeline import index_unindexed_versions
    from app.main import app
    from app.memory import get_memory_report
    from app.models import Document, DocumentVersion
    from app.retrieval.embeddings import embed_query

    with TestClient(app) as client:
        # Stage 1: Startup already logged by lifespan; fetch admin token & verify /api/admin/memory
        login_res = client.post(
            "/api/auth/login",
            json={"email": "rohan.admin@kestrel.demo", "password": "DemoAdmin@2026"},
        )
        assert login_res.status_code == 200, login_res.text
        admin_headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

        # Stage 2: Load embedding model on demand
        embed_query("What is the airport cab reimbursement cap?")

        # Stage 3: Force indexing of seeded documents so baseline indexing RSS is captured
        db = SessionLocal()
        try:
            db.query(DocumentVersion).update({"is_indexed": False})
            db.commit()
            index_unindexed_versions(db)
        finally:
            db.close()

        # Stage 4: OCR upload via API endpoint
        pdf_bytes = _build_scanned_pdf_bytes()
        upload_res = client.post(
            "/api/documents/upload",
            headers=admin_headers,
            files={"file": ("memory_probe_scan.pdf", pdf_bytes, "application/pdf")},
            data={
                "title": "Memory Probe Scanned Policy",
                "domain": "company_procedures",
                "version_label": "v1",
                "effective_date": "2026-01-01",
                "access_level": "all",
                "supersede_previous": "true",
            },
        )
        assert upload_res.status_code == 200, upload_res.text
        uploaded_ver_id = upload_res.json()["version_id"]

        # Read admin memory endpoint directly
        mem_res = client.get("/api/admin/memory", headers=admin_headers)
        assert mem_res.status_code == 200, mem_res.text
        report = mem_res.json()

        # Clean up temporary synthetic upload document so demo catalog remains clean
        db = SessionLocal()
        try:
            ver = db.get(DocumentVersion, uploaded_ver_id)
            if ver is not None:
                from app.retrieval import bm25_store, vector_store

                vector_store.delete_version_chunks(ver.id)
                bm25_store.delete_version_chunks(ver.id)
                fpath = Path(ver.file_path)
                doc = ver.document
                db.delete(ver)
                if doc is not None and len(doc.versions) <= 1:
                    db.delete(doc)
                db.commit()
                if fpath.exists():
                    fpath.unlink()
        finally:
            db.close()

        print("=== RSS MEMORY REPORT ===")
        print(json.dumps(report, indent=2))
        print("\nCompact stage summary:")
        for item in report["stages"]:
            print(f"  - {item['stage']:12s}: {item['rss_mb']:8.2f} MB  ({item.get('detail') or ''})")
        print(f"  - {'peak':12s}: {report['peak_rss_mb']:8.2f} MB")


if __name__ == "__main__":
    main()
