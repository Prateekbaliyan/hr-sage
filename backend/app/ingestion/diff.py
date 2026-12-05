"""Policy Change Intelligence: section-by-section redline diff and cross-document conflict check."""

import difflib
import re
from sqlalchemy.orm import Session

from app.ingestion.chunker import SECTION_RE
from app.ingestion.parser import parse_document_pages
from app.models import Document, DocumentVersion


def _extract_sections_map(version: DocumentVersion) -> dict[str, str]:
    """Return ordered mapping {section_title: body_text} for a DocumentVersion."""
    pages = version.ocr_pages_json
    if not pages:
        parsed = parse_document_pages(version.file_path)
        full_text = "\n".join(p.text for p in parsed)
    else:
        full_text = "\n".join(p.get("text", "") for p in pages)

    matches = list(SECTION_RE.finditer(full_text))
    if not matches:
        return {"Document Body": full_text.strip()}

    sections: dict[str, str] = {}
    for i, m in enumerate(matches):
        heading = re.sub(r"\s+", " ", m.group(1).strip())
        start = m.end()
        end = matches[i + 1].start() if i + 1 < len(matches) else len(full_text)
        body = re.sub(r"\s+", " ", full_text[start:end].strip())
        sections[heading] = body
    return sections


def _section_key(heading: str) -> str:
    """Normalize 'Section 2.1 - Annual Paid Leave' -> 'Section 2.1' for matching across revisions."""
    m = re.match(r"(Section\s+\d+(?:\.\d+)*)", heading, re.IGNORECASE)
    return m.group(1).lower() if m else heading.lower()


def _detect_cross_doc_conflicts(
    new_sections: dict[str, str],
    other_active_docs: list[Document],
    current_doc_id: int,
) -> list[dict]:
    """Flag potential numeric or policy conflicts against other active documents."""
    conflicts: list[dict] = []
    new_joined = " ".join(f"{k} {v}" for k, v in new_sections.items()).lower()

    for other_doc in other_active_docs:
        if other_doc.id == current_doc_id:
            continue
        active_ver = next((v for v in other_doc.versions if v.status == "active"), None)
        if active_ver is None:
            continue
        other_sections = _extract_sections_map(active_ver)
        other_joined = " ".join(f"{k} {v}" for k, v in other_sections.items()).lower()

        # Check WFH / remote days discrepancy
        if ("work from home" in new_joined or "remotely" in new_joined) and (
            "work from home" in other_joined or "remotely" in other_joined
        ):
            new_days = re.findall(r"(\d+)\s+days?\s+per\s+week", new_joined)
            other_days = re.findall(r"(\d+)\s+days?\s+per\s+week", other_joined)
            if new_days and other_days and set(new_days) != set(other_days):
                conflicts.append(
                    {
                        "other_document": other_doc.title,
                        "other_version": active_ver.version_label,
                        "topic": "Work From Home weekly day limit",
                        "detail": (
                            f"New version specifies {new_days[0]} days/week while "
                            f"{other_doc.title} ({active_ver.version_label}) specifies {other_days[0]} days/week."
                        ),
                    }
                )
    return conflicts


def compute_policy_diff(
    db: Session,
    new_version: DocumentVersion,
    old_version: DocumentVersion | None = None,
) -> dict:
    """Compare new_version against old_version section by section and flag conflicts."""
    doc = new_version.document
    if old_version is None:
        # Pick the most recent prior version of the same document by primary key
        candidates = [v for v in doc.versions if v.id < new_version.id]
        candidates.sort(key=lambda v: v.id, reverse=True)
        old_version = candidates[0] if candidates else None

    new_sections = _extract_sections_map(new_version)
    other_docs = db.query(Document).all()
    conflicts = _detect_cross_doc_conflicts(new_sections, other_docs, doc.id)

    if old_version is None:
        items = [
            {
                "section_heading": heading,
                "change_type": "added",
                "old_text": "",
                "new_text": body,
            }
            for heading, body in new_sections.items()
        ]
        summary = {
            "has_previous_version": False,
            "previous_version_label": None,
            "new_version_label": new_version.version_label,
            "counts": {"added": len(items), "removed": 0, "modified": 0, "unchanged": 0},
            "plain_summary": f"Initial version ({new_version.version_label}) with {len(items)} sections.",
            "flagged_conflicts": conflicts,
            "sections": items,
        }
        new_version.diff_summary_json = summary
        db.flush()
        return summary

    old_sections = _extract_sections_map(old_version)
    old_by_key = {_section_key(h): (h, b) for h, b in old_sections.items()}
    new_by_key = {_section_key(h): (h, b) for h, b in new_sections.items()}

    all_keys = list(dict.fromkeys([*old_by_key.keys(), *new_by_key.keys()]))
    items: list[dict] = []
    counts = {"added": 0, "removed": 0, "modified": 0, "unchanged": 0}
    changed_headings: list[str] = []

    for key in all_keys:
        in_old = key in old_by_key
        in_new = key in new_by_key
        if in_new and not in_old:
            h_new, b_new = new_by_key[key]
            counts["added"] += 1
            changed_headings.append(f"Added {h_new}")
            items.append(
                {
                    "section_heading": h_new,
                    "change_type": "added",
                    "old_text": "",
                    "new_text": b_new,
                }
            )
        elif in_old and not in_new:
            h_old, b_old = old_by_key[key]
            counts["removed"] += 1
            changed_headings.append(f"Removed {h_old}")
            items.append(
                {
                    "section_heading": h_old,
                    "change_type": "removed",
                    "old_text": b_old,
                    "new_text": "",
                }
            )
        else:
            h_old, b_old = old_by_key[key]
            h_new, b_new = new_by_key[key]
            if b_old == b_new and h_old == h_new:
                counts["unchanged"] += 1
                items.append(
                    {
                        "section_heading": h_new,
                        "change_type": "unchanged",
                        "old_text": b_old,
                        "new_text": b_new,
                    }
                )
            else:
                counts["modified"] += 1
                changed_headings.append(f"Modified {h_new}")
                ratio = round(difflib.SequenceMatcher(None, b_old, b_new).similarity() if hasattr(difflib.SequenceMatcher, "similarity") else difflib.SequenceMatcher(None, b_old, b_new).ratio(), 2)
                items.append(
                    {
                        "section_heading": h_new,
                        "change_type": "modified",
                        "old_text": b_old,
                        "new_text": b_new,
                        "similarity": ratio,
                    }
                )

    plain = (
        f"Compared {old_version.version_label} -> {new_version.version_label}: "
        f"{counts['modified']} modified, {counts['added']} added, "
        f"{counts['removed']} removed, {counts['unchanged']} unchanged."
    )
    if changed_headings:
        plain += " Key updates: " + "; ".join(changed_headings[:4]) + "."

    summary = {
        "has_previous_version": True,
        "previous_version_id": old_version.id,
        "previous_version_label": old_version.version_label,
        "new_version_label": new_version.version_label,
        "counts": counts,
        "plain_summary": plain,
        "flagged_conflicts": conflicts,
        "sections": items,
    }
    new_version.diff_summary_json = summary
    db.flush()
    return summary
