"""Built-in evaluation runner executing eval/test_cases.json and computing Section 12 metrics."""

import csv
import io
import json
import time
from sqlalchemy.orm import Session

from app.agents.graph import run_agent_workflow
from app.config import get_project_root
from app.ingestion.pipeline import index_unindexed_versions
from app.models import User


def load_test_cases() -> list[dict]:
    """Load evaluation cases from eval/test_cases.json."""
    path = get_project_root() / "eval" / "test_cases.json"
    return json.loads(path.read_text(encoding="utf-8"))


def _evaluate_case(case: dict, state: dict, latency_ms: float) -> dict:
    actual_decision = state.get("decision", "ANSWER")
    expected_decision = case["expected_decision"]
    citations = state.get("citations", [])
    answer = state.get("answer", "")
    ans_low = answer.lower()

    decision_ok = actual_decision == expected_decision

    citation_ok = True
    if case.get("expected_doc_contains"):
        doc_sub = case["expected_doc_contains"].lower()
        citation_ok = any(doc_sub in c.get("document_name", "").lower() for c in citations)
    if citation_ok and case.get("expected_version"):
        ver = case["expected_version"]
        citation_ok = any(c.get("version") == ver for c in citations)
    if citation_ok and case.get("expect_ocr"):
        citation_ok = any(c.get("ocr") is True for c in citations)

    content_ok = True
    expected_terms = case.get("expected_answer_contains") or []
    if expected_terms:
        content_ok = any(term.lower() in ans_low for term in expected_terms)

    passed = decision_ok and citation_ok and content_ok

    # Hallucination proxy: answered confidently without citations, or answered on an unanswerable case
    hallucinated = (actual_decision == "ANSWER" and len(citations) == 0) or (
        case["category"] == "unanswerable" and actual_decision == "ANSWER"
    )

    return {
        "id": case["id"],
        "category": case["category"],
        "question": case["question"],
        "expected_decision": expected_decision,
        "actual_decision": actual_decision,
        "citation_ok": citation_ok,
        "content_ok": content_ok,
        "hallucinated": hallucinated,
        "passed": passed,
        "latency_ms": round(latency_ms, 1),
        "cited_sources": [f"{c.get('document_name')} ({c.get('version')})" for c in citations[:2]],
    }


def run_evaluation_suite(db: Session, actor_user: User) -> dict:
    """Execute all eval/test_cases.json prompts and compute summary metrics."""
    index_unindexed_versions(db)
    cases = load_test_cases()

    results: list[dict] = []
    for case in cases:
        t0 = time.perf_counter()
        # Run in a savepoint-like way: rollback ticket side-effects created during eval
        state = run_agent_workflow(
            question=case["question"],
            user=actor_user,
            db=db,
            context_override=case.get("context"),
        )
        db.rollback()
        latency_ms = (time.perf_counter() - t0) * 1000.0
        results.append(_evaluate_case(case, state, latency_ms))

    total = len(results)
    passed_count = sum(1 for r in results if r["passed"])

    # Section 12 metrics
    cite_cases = [r for r in results if r["category"] in {"answerable", "outdated", "conflicting"}]
    citation_accuracy = (
        round(sum(1 for r in cite_cases if r["citation_ok"]) / len(cite_cases), 3)
        if cite_cases
        else 1.0
    )

    unans_cases = [r for r in results if r["category"] == "unanswerable"]
    correct_abstain_rate = (
        round(
            sum(1 for r in unans_cases if r["actual_decision"] in {"ESCALATE", "CLARIFY"})
            / len(unans_cases),
            3,
        )
        if unans_cases
        else 1.0
    )

    hallucination_rate = (
        round(sum(1 for r in results if r["hallucinated"]) / total, 3) if total else 0.0
    )

    clar_cases = [r for r in results if r["category"] == "clarification"]
    clarification_rate = (
        round(
            sum(1 for r in clar_cases if r["actual_decision"] == "CLARIFY") / len(clar_cases),
            3,
        )
        if clar_cases
        else round(
            sum(1 for r in results if r["actual_decision"] == "CLARIFY") / max(1, total), 3
        )
    )

    avg_latency_ms = round(sum(r["latency_ms"] for r in results) / total, 1) if total else 0.0

    return {
        "total_cases": total,
        "passed_cases": passed_count,
        "pass_rate": round(passed_count / total, 3) if total else 0.0,
        "metrics": {
            "citation_accuracy": citation_accuracy,
            "correct_abstain_rate": correct_abstain_rate,
            "hallucination_rate": hallucination_rate,
            "clarification_rate": clarification_rate,
            "avg_latency_ms": avg_latency_ms,
        },
        "results": results,
    }


def evaluation_to_csv(report: dict) -> str:
    """Serialize evaluation case results and summary metrics to CSV for project reports."""
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "ID",
            "Category",
            "Question",
            "Expected Decision",
            "Actual Decision",
            "Citation OK",
            "Content OK",
            "Hallucinated",
            "Passed",
            "Latency (ms)",
            "Cited Sources",
        ]
    )
    for row in report["results"]:
        writer.writerow(
            [
                row["id"],
                row["category"],
                row["question"],
                row["expected_decision"],
                row["actual_decision"],
                row["citation_ok"],
                row["content_ok"],
                row["hallucinated"],
                row["passed"],
                row["latency_ms"],
                "; ".join(row["cited_sources"]),
            ]
        )
    writer.writerow([])
    writer.writerow(["Metric", "Value"])
    for k, v in report["metrics"].items():
        writer.writerow([k, v])
    return buf.getvalue()
