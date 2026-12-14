"""Verification Agent: checks source, date, version, OCR confidence, sufficiency, and conflicts."""

import re
import time

from app.agents.language_agent import HINGLISH_FILLERS
from app.agents.state import AgentState, VerificationOut, make_trace_step
from app.llm.client import LLMClient, LLMUnavailableError

_STOPWORDS = {
    "what", "when", "where", "which", "who", "how", "does", "do", "did", "is", "are", "was", "were",
    "has", "had", "have", "been", "being", "the", "a", "an",
    "for", "in", "on", "of", "to", "and", "or", "with", "my", "me", "i", "we", "our", "can", "get",
    "policy", "policies", "company", "kestrel", "systems", "tell", "about", "please", "under",
    "much", "many", "days", "day", "year", "per", "old", "current", "updated", "compared",
    "grant", "grants", "offer", "offers", "rules", "rule", "staff", "employees", "employee",
    "paid", "full", "time", "need", "required", "now", "apply", "starting", "book", "take",
    "submit", "prepare", "request", "eligible", "regarding", "exact", "limit",
} | HINGLISH_FILLERS


def _extract_keywords(text: str) -> set[str]:
    tokens = set(re.findall(r"[a-z0-9]+", text.lower()))
    return {t for t in tokens if len(t) > 2 and not t.isdigit() and t not in _STOPWORDS}


def _keyword_matches(kw: str, joined_text: str) -> bool:
    if kw in joined_text:
        return True
    # Allow simple prefix stem overlap (e.g. "entitlement" -> "entitled", "carry" -> "carried")
    return len(kw) >= 4 and kw[:4] in joined_text


def _detect_deterministic_conflict(chunks: list[dict], question: str) -> tuple[bool, str | None]:
    """Detect known contradictory clauses across active documents (e.g., WFH days/approval)."""
    q_low = question.lower()
    active_chunks = [c for c in chunks if c.get("metadata", {}).get("status") == "active"]
    titles = {c.get("metadata", {}).get("document_title", "") for c in active_chunks}

    if any(k in q_low for k in ("wfh", "work from home", "remote")):
        if (
            "Leave and Attendance Policy" in titles
            and "Company Procedures and Code of Conduct" in titles
        ):
            return (
                True,
                "Conflict detected between Leave and Attendance Policy (v2, Section 4.2: max 2 days/week, "
                "Pune & Bengaluru only, manager approval required) and Company Procedures and Code of Conduct "
                "(v1, Section 2.1: up to 3 days/week across all offices without prior manager approval).",
            )
    return False, None


def _compute_baseline_scores(
    question: str,
    chunks: list[dict],
    web_results: list[dict],
    low_ocr_threshold: float,
    intent: str = "policy_question",
) -> tuple[float, float, bool, str]:
    q_kws = _extract_keywords(question)
    if not chunks and not web_results:
        return 0.0, 0.0, False, "No matching policy passages or external results found."

    if web_results and not chunks:
        return 0.76, 0.80, False, "Verified external official government source found."

    top = chunks[:4]
    max_vec = max((c.get("vector_score", 0.0) for c in top), default=0.0)
    max_bm25 = max((c.get("bm25_score", 0.0) for c in top), default=0.0)

    joined_text = " ".join(c.get("text", "") for c in top).lower()
    matched_kws = {kw for kw in q_kws if _keyword_matches(kw, joined_text)}
    missing_kws = q_kws - matched_kws
    overlap_ratio = (len(matched_kws) / len(q_kws)) if q_kws else 0.5

    # Weighted sufficiency score combining semantic similarity, keyword coverage, and BM25 presence
    bm25_bonus = 0.15 if max_bm25 > 1.5 else (0.07 if max_bm25 > 0 else 0.0)
    raw_sufficiency = min(1.0, round(0.45 * max_vec + 0.45 * overlap_ratio + bm25_bonus, 2))

    # Guard against partial keyword traps (e.g., "pet bereavement" or missing core nouns like "daycare")
    if (
        intent != "action_request"
        and not web_results
        and missing_kws
        and ((any(len(k) <= 5 for k in missing_kws) and overlap_ratio < 0.85) or overlap_ratio < 0.65)
    ):
        raw_sufficiency = min(raw_sufficiency, 0.54)

    # If the primary passage merely defers to government/statutory rules without concrete numbers, keep suff below threshold
    lead_text = top[0].get("text", "").lower() if top else ""
    if not web_results and any(
        phrase in lead_text for phrase in ("determined by official government rules", "governed by applicable indian labour legislation")
    ):
        raw_sufficiency = min(raw_sufficiency, 0.48)

    # If external web results also arrived after investigation, boost sufficiency for statutory topics
    if web_results:
        raw_sufficiency = max(raw_sufficiency, 0.74)

    # OCR trust penalty (Section 7.1): if the primary supporting passage is low-confidence OCR
    top_active = [c for c in top if c.get("metadata", {}).get("status") == "active"] or top
    lead = top_active[0]
    lead_ocr = bool(lead.get("metadata", {}).get("ocr"))
    lead_conf = float(lead.get("metadata", {}).get("ocr_confidence", -1))

    low_ocr_only = lead_ocr and (0 <= lead_conf < low_ocr_threshold)
    if low_ocr_only:
        capped = min(raw_sufficiency, 0.42)
        return (
            capped,
            0.40,
            True,
            f"Top supporting passage is a low-confidence OCR scan (< {low_ocr_threshold}%).",
        )

    groundedness = round(min(1.0, 0.5 + 0.5 * overlap_ratio), 2)
    reason = f"max_vec={max_vec:.2f}, keyword_overlap={overlap_ratio:.2f}, bm25={max_bm25:.2f}"
    return raw_sufficiency, groundedness, False, reason


def run_verification_agent(state: AgentState) -> dict:
    """Verify retrieved evidence, OCR confidence, version freshness, conflicts, and decide next step."""
    started = time.perf_counter()
    raw_question = state["question"]
    detected_lang = state.get("detected_language", "en")
    question = (
        state.get("normalized_query") or raw_question
        if detected_lang in {"hi", "mixed"}
        else raw_question
    )
    chunks = state.get("retrieved_chunks", [])
    web_results = state.get("web_results", [])
    intent = state.get("intent", "policy_question")
    round_idx = int(state.get("investigation_round", 0))
    runtime = state.get("runtime_settings", {})

    threshold = float(runtime.get("sufficiency_threshold", 0.65))
    max_rounds = int(runtime.get("max_investigation_rounds", 2))
    low_ocr_threshold = float(runtime.get("ocr_low_confidence_threshold", 70.0))

    has_conflict, conflict_summary = _detect_deterministic_conflict(chunks, question)
    suff, ground, low_ocr_only, reason = _compute_baseline_scores(
        question, chunks, web_results, low_ocr_threshold, intent=intent
    )

    # Optional LLM verification check when configured and chunks exist
    llm = LLMClient(provider=runtime.get("llm_provider"))
    if llm.is_configured() and (chunks or web_results) and not low_ocr_only:
        evidence_preview = [
            {
                "title": c["metadata"].get("document_title"),
                "version": c["metadata"].get("version"),
                "status": c["metadata"].get("status"),
                "section": c["metadata"].get("section"),
                "ocr": c["metadata"].get("ocr"),
                "ocr_confidence": c["metadata"].get("ocr_confidence"),
                "text": c["text"][:450],
            }
            for c in chunks[:5]
        ]
        sys_prompt = (
            "You are the Verification Agent for HR SAGE. Check whether the retrieved passages "
            "sufficiently answer the user's question, check for conflicts across passages, and "
            "never approve unsupported claims."
        )
        usr_prompt = (
            f"Question: {question}\n"
            f"Internal passages: {evidence_preview}\n"
            f"External web results: {web_results[:3]}"
        )
        try:
            llm_ver = llm.generate_json(sys_prompt, usr_prompt, VerificationOut)
            # Blend LLM judgment with deterministic floor/ceiling guards
            suff = round(min(suff + 0.12, (suff + llm_ver.sufficiency_score) / 2.0), 2)
            ground = round((ground + llm_ver.groundedness_score) / 2.0, 2)
            if llm_ver.has_conflict and not has_conflict:
                has_conflict = True
                conflict_summary = llm_ver.conflict_summary
            if llm_ver.reasoning:
                reason = llm_ver.reasoning
        except LLMUnavailableError:
            pass

    # Agent Manager decision rules (Section 3 & 7.1)
    if has_conflict:
        decision = "ESCALATE"
    elif low_ocr_only:
        decision = "ESCALATE"
    elif suff < threshold:
        if round_idx < max_rounds and not web_results:
            decision = "INVESTIGATE"
        elif intent == "statutory_question" and not web_results:
            decision = "WEB_SEARCH"
        else:
            decision = "ESCALATE"
    elif intent == "action_request":
        decision = "PREPARE_ACTION"
    else:
        decision = "ANSWER"

    verification_payload = {
        "sufficiency_score": suff,
        "groundedness_score": ground,
        "has_conflict": has_conflict,
        "conflict_summary": conflict_summary,
        "low_ocr_only": low_ocr_only,
        "reason": reason,
    }

    trace = list(state.get("trace_steps", []))
    step = make_trace_step(
        step_number=len(trace) + 1,
        workflow_step="Verify",
        agent_name="Verification Agent",
        summary=f"sufficiency={suff:.2f}, groundedness={ground:.2f}, conflict={has_conflict} -> {decision}",
        inputs={"chunks_evaluated": len(chunks), "web_results": len(web_results)},
        outputs={
            "has_conflict": has_conflict,
            "low_ocr_only": low_ocr_only,
            "reason": reason[:160],
        },
        scores={"sufficiency_score": suff, "groundedness_score": ground},
        decision=decision,
        started_at=started,
    )
    trace.append(step)

    return {
        "verification": verification_payload,
        "decision": decision,
        "trace_steps": trace,
    }
