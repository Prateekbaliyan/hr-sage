"""Section-aware chunker preserving document, section, version, date, and OCR metadata."""

from dataclasses import dataclass
import re

from app.ingestion.parser import ExtractedPage

# Matches headings like "Section 2.1 - Annual Paid Leave" or "Section 1.2: ..."
SECTION_RE = re.compile(
    r"^(Section\s+\d+(?:\.\d+)*\s*[-–:]?\s*.*)$",
    re.IGNORECASE | re.MULTILINE,
)


@dataclass
class PolicyChunk:
    """Indexed policy unit with full provenance metadata."""

    chunk_id: str
    text: str
    metadata: dict


def _split_into_section_blocks(page_text: str) -> list[tuple[str, str]]:
    """Split a page's text into (section_label, body) blocks."""
    matches = list(SECTION_RE.finditer(page_text))
    if not matches:
        return [("General", page_text.strip())]

    blocks: list[tuple[str, str]] = []
    # Keep preamble text before first Section heading if substantial
    preamble = page_text[: matches[0].start()].strip()
    if len(preamble) > 40:
        blocks.append(("Header / Overview", preamble))

    for i, m in enumerate(matches):
        heading = m.group(1).strip()
        start = m.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(page_text)
        body = page_text[start:end].strip()
        combined = f"{heading}\n{body}".strip() if body else heading
        blocks.append((heading, combined))
    return blocks


def _subchunk_text(text: str, max_chars: int = 850, overlap: int = 120) -> list[str]:
    """Split long sections into overlapping character windows on sentence/space boundaries."""
    if len(text) <= max_chars:
        return [text]
    chunks: list[str] = []
    start = 0
    while start < len(text):
        end = min(start + max_chars, len(text))
        if end < len(text):
            split_at = text.rfind(" ", start + max_chars // 2, end)
            if split_at != -1:
                end = split_at
        piece = text[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(text):
            break
        start = max(0, end - overlap)
    return chunks


def chunk_extracted_pages(
    pages: list[ExtractedPage],
    document_id: int,
    version_id: int,
    document_title: str,
    domain: str,
    version_label: str,
    effective_date: str,
    status: str,
    access_level: str,
) -> list[PolicyChunk]:
    """Convert extracted pages into section-aware PolicyChunks with rich metadata."""
    all_chunks: list[PolicyChunk] = []
    seq = 0

    for page in pages:
        if not page.text.strip():
            continue
        blocks = _split_into_section_blocks(page.text)
        for section_label, block_text in blocks:
            for piece in _subchunk_text(block_text):
                seq += 1
                chunk_id = f"doc{document_id}_ver{version_id}_c{seq}"
                metadata = {
                    "chunk_id": chunk_id,
                    "document_id": document_id,
                    "version_id": version_id,
                    "document_title": document_title,
                    "domain": domain,
                    "section": section_label[:120],
                    "page": page.page_number,
                    "version": version_label,
                    "effective_date": effective_date,
                    "status": status,
                    "access_level": access_level,
                    "ocr": page.ocr,
                    "ocr_confidence": (
                        float(page.ocr_confidence) if page.ocr_confidence is not None else -1.0
                    ),
                    "ocr_engine": page.ocr_engine or "native",
                }
                all_chunks.append(PolicyChunk(chunk_id=chunk_id, text=piece, metadata=metadata))

    return all_chunks
