"""Multi-format policy parser (PDF with per-page OCR detection, DOCX, PNG/JPG)."""

from dataclasses import dataclass
import gc
from pathlib import Path

from app.ingestion.ocr import run_ocr_on_image


@dataclass
class ExtractedPage:
    """Parsed text and OCR telemetry for a single page (or logical section page)."""

    page_number: int
    text: str
    ocr: bool
    ocr_confidence: float | None
    ocr_engine: str | None
    char_count: int


def parse_document_pages(
    file_path: str | Path,
    min_chars_per_page: int = 50,
    ocr_dpi: int = 200,
    ocr_language: str = "eng",
    force_rapidocr: bool = False,
) -> list[ExtractedPage]:
    """Extract text page by page from PDF, DOCX, PNG, or JPG with automatic OCR."""
    path = Path(file_path)
    ext = path.suffix.lower().lstrip(".")

    if ext == "pdf":
        return _parse_pdf(
            path,
            min_chars_per_page=min_chars_per_page,
            ocr_dpi=ocr_dpi,
            ocr_language=ocr_language,
            force_rapidocr=force_rapidocr,
        )
    if ext == "docx":
        return _parse_docx(path)
    if ext in {"png", "jpg", "jpeg"}:
        return _parse_image(path, ocr_language=ocr_language, force_rapidocr=force_rapidocr)

    raise ValueError(f"Unsupported document type: .{ext}")


def _parse_pdf(
    path: Path,
    min_chars_per_page: int,
    ocr_dpi: int,
    ocr_language: str,
    force_rapidocr: bool,
) -> list[ExtractedPage]:
    import pymupdf
    from PIL import Image

    pages: list[ExtractedPage] = []
    doc = pymupdf.open(str(path))
    try:
        total_pages = len(doc)
        for page_idx in range(total_pages):
            page = doc.load_page(page_idx)
            native_text = (page.get_text("text") or "").strip()
            if len(native_text) >= min_chars_per_page:
                pages.append(
                    ExtractedPage(
                        page_number=page_idx + 1,
                        text=native_text,
                        ocr=False,
                        ocr_confidence=None,
                        ocr_engine=None,
                        char_count=len(native_text),
                    )
                )
            else:
                pix = page.get_pixmap(dpi=ocr_dpi)
                img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
                del pix
                try:
                    ocr_res = run_ocr_on_image(
                        img, language=ocr_language, force_fallback=force_rapidocr
                    )
                finally:
                    img.close()
                    del img
                    gc.collect()
                pages.append(
                    ExtractedPage(
                        page_number=page_idx + 1,
                        text=ocr_res.text,
                        ocr=True,
                        ocr_confidence=ocr_res.confidence,
                        ocr_engine=ocr_res.engine,
                        char_count=len(ocr_res.text),
                    )
                )
            del page
    finally:
        doc.close()
    return pages


def _parse_docx(path: Path) -> list[ExtractedPage]:
    from docx import Document as DocxDocument

    doc = DocxDocument(str(path))
    lines = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
    for table in doc.tables:
        for row in table.rows:
            cells = [c.text.strip() for c in row.cells if c.text.strip()]
            if cells:
                lines.append(" | ".join(cells))
    full_text = "\n".join(lines).strip()
    return [
        ExtractedPage(
            page_number=1,
            text=full_text,
            ocr=False,
            ocr_confidence=None,
            ocr_engine=None,
            char_count=len(full_text),
        )
    ]


def _parse_image(
    path: Path,
    ocr_language: str,
    force_rapidocr: bool,
) -> list[ExtractedPage]:
    from PIL import Image

    with Image.open(path) as img:
        ocr_res = run_ocr_on_image(img, language=ocr_language, force_fallback=force_rapidocr)
    return [
        ExtractedPage(
            page_number=1,
            text=ocr_res.text,
            ocr=True,
            ocr_confidence=ocr_res.confidence,
            ocr_engine=ocr_res.engine,
            char_count=len(ocr_res.text),
        )
    ]
