"""Action / Response Agent: drafts cited answers, clarifications, escalations, or HR action drafts."""

import json
import re
import time
from sqlalchemy.orm import Session

from app.agents.state import AgentState, SynthesisOut, make_trace_step
from app.audit import record_audit
from app.config import get_settings
from app.llm.client import LLMClient, LLMUnavailableError
from app.models import ActionRequest, Ticket, User


def _best_sentence(passage: str, question: str) -> str:
    """Pick the sentence in passage with highest keyword overlap to the question."""
    normalized = re.sub(r"\s*\n+\s*", " ", passage).strip()
    # Split only on sentence boundaries followed by a capital letter, preserving 'Rs. 1,800' and 'Pvt. Ltd.'
    sentences = [
        s.strip()
        for s in re.split(r"(?<!Pvt\.)(?<!Ltd\.)(?<!Rs\.)(?<=[.!?])\s+(?=[A-Z])", normalized)
        if len(s.strip()) > 12
    ]
    if not sentences:
        return normalized[:300]
    q_words = set(re.findall(r"[a-z0-9]+", question.lower()))
    scored = sorted(
        sentences,
        key=lambda s: len(q_words & set(re.findall(r"[a-z0-9]+", s.lower()))),
        reverse=True,
    )
    return scored[0]


def _build_citations(
    chunks: list[dict],
    web_results: list[dict],
    question: str,
    sufficiency_score: float,
    highlighted_map: dict[str, str] | None = None,
) -> list[dict]:
    citations: list[dict] = []
    seen_keys: set[str] = set()

    for c in chunks[:4]:
        meta = c.get("metadata", {})
        key = f"{meta.get('document_title')}|{meta.get('version')}|{meta.get('section')}|{meta.get('page')}"
        if key in seen_keys:
            continue
        seen_keys.add(key)
        chunk_id = c["chunk_id"]
        highlight = (highlighted_map or {}).get(chunk_id) or _best_sentence(c["text"], question)
        citations.append(
            {
                "chunk_id": chunk_id,
                "document_name": meta.get("document_title", "HR Policy"),
                "version": meta.get("version", "v1"),
                "section": meta.get("section", "General"),
                "page": meta.get("page", 1),
                "effective_date": meta.get("effective_date", ""),
                "status": meta.get("status", "active"),
                "passage": c["text"],
                "highlighted_sentence": highlight,
                "source_type": "Internal",
                "sufficiency_score": sufficiency_score,
                "ocr": bool(meta.get("ocr", False)),
                "ocr_confidence": (
                    meta.get("ocr_confidence")
                    if meta.get("ocr_confidence", -1) >= 0
                    else None
                ),
                "url": None,
            }
        )

    for idx, w in enumerate(web_results[:3], start=1):
        citations.append(
            {
                "chunk_id": f"ext_{idx}",
                "document_name": f"{w.get('title', 'Official Source')} ({w.get('domain', 'gov.in')})",
                "version": "External",
                "section": w.get("domain", "External"),
                "page": 1,
                "effective_date": "External Web",
                "status": "external",
                "passage": w.get("snippet", ""),
                "highlighted_sentence": w.get("snippet", "")[:220],
                "source_type": "External",
                "sufficiency_score": sufficiency_score,
                "ocr": False,
                "ocr_confidence": None,
                "url": w.get("url"),
            }
        )

    return citations


def _synthesize_answer(
    question: str,
    chunks: list[dict],
    web_results: list[dict],
    user_context: dict,
    runtime: dict,
    detected_language: str = "en",
) -> tuple[str, dict[str, str]]:
    llm = LLMClient(provider=runtime.get("llm_provider"))
    if llm.is_configured() and (chunks or web_results):
        ctx_summary = {
            "employment_type": user_context.get("employment_type"),
            "location": user_context.get("location"),
            "job_title": user_context.get("job_title"),
        }
        evidence_payload = [
            {
                "chunk_id": c["chunk_id"],
                "doc": c["metadata"].get("document_title"),
                "version": c["metadata"].get("version"),
                "section": c["metadata"].get("section"),
                "page": c["metadata"].get("page"),
                "effective_date": c["metadata"].get("effective_date"),
                "status": c["metadata"].get("status"),
                "text": c["text"],
            }
            for c in chunks[:4]
        ]
        sys_prompt = (
            "You are the Action / Response Agent for HR SAGE. Write a concise, clear, strictly grounded "
            "answer using ONLY the provided internal policy passages and external results. "
            "Always cite inline as [Document Name, version, section, eff. date]. "
            f"Respond in Hindi if detected_language='{detected_language}' is 'hi', clear natural Hinglish/Hindi if detected_language is 'mixed', otherwise clear English (keeping policy terms/citations exact). "
            "If external sources are used, label them explicitly as External and state that company policy takes priority. "
            "If both active and superseded versions appear, prioritize the active version and note the change briefly."
        )
        usr_prompt = (
            f"Question: {question}\n"
            f"Employee context: {ctx_summary}\n"
            f"Internal passages: {evidence_payload}\n"
            f"External web results: {web_results[:3]}"
        )
        try:
            out = llm.generate_json(sys_prompt, usr_prompt, SynthesisOut)
            return out.answer, out.highlighted_sentences
        except LLMUnavailableError:
            pass

    # Deterministic grounded synthesis when LLM key is absent or unavailable
    parts: list[str] = []
    highlights: dict[str, str] = {}
    if chunks:
        active_first = sorted(
            chunks[:3],
            key=lambda c: 0 if c["metadata"].get("status") == "active" else 1,
        )
        lead = active_first[0]
        meta = lead["metadata"]
        best = _best_sentence(lead["text"], question)
        highlights[lead["chunk_id"]] = best
        parts.append(
            f"{best} [{meta.get('document_title')}, {meta.get('version')}, "
            f"{meta.get('section')}, p.{meta.get('page')}, eff. {meta.get('effective_date')}]"
        )
        if len(active_first) > 1:
            second = active_first[1]
            s_meta = second["metadata"]
            s_best = _best_sentence(second["text"], question)
            if s_best != best:
                highlights[second["chunk_id"]] = s_best
                suffix = " (superseded)" if s_meta.get("status") == "superseded" else ""
                parts.append(
                    f"Additionally{suffix}: {s_best} [{s_meta.get('document_title')}, "
                    f"{s_meta.get('version')}, {s_meta.get('section')}, eff. {s_meta.get('effective_date')}]"
                )
    if web_results:
        ext_lines = [
            f"[External: {w.get('domain')}] {w.get('title')} — {w.get('snippet', '')[:220]}"
            for w in web_results[:2]
        ]
        parts.append(
            "External official reference (company policy always takes priority):\n"
            + "\n".join(ext_lines)
        )
    joined = "\n\n".join(parts)
    if detected_language == "hi" and joined:
        joined = f"सत्यापित HR नीति के अनुसार (Verified Policy Reference):\n\n{joined}"
    return joined, highlights


def _load_employee_record(employee_id: str | None) -> dict:
    if not employee_id:
        return {}
    emp_path = get_settings().data_dir / "employees.json"
    if not emp_path.exists():
        return {}
    data = json.loads(emp_path.read_text(encoding="utf-8"))
    return data.get(employee_id, {})


def _build_action_draft(
    db: Session,
    user: User,
    conversation_id: int | None,
    action_type: str,
    question: str,
    entities: dict,
) -> dict:
    emp_record = _load_employee_record(user.employee_id)
    if action_type == "leave_request":
        payload = {
            "employee_id": user.employee_id or f"USR-{user.id}",
            "leave_type": entities.get("leave_type", "annual"),
            "dates": entities.get("dates", "2026-04-14 to 2026-04-15"),
            "days": int(entities.get("days", 2)) if str(entities.get("days", "")).isdigit() else 2,
            "reason": question[:160],
            "available_balance": emp_record.get("leave_balances", {}),
            "manager_name": emp_record.get("manager_name", "Reporting Manager"),
        }
    elif action_type == "onboarding_checklist":
        payload = {
            "employee_id": user.employee_id or f"USR-{user.id}",
            "location": user.location,
            "items": [
                {"task": "Submit PAN, Aadhaar, bank cheque, and signed NDA", "done": False},
                {"task": "Collect laptop and activate SSO + MFA", "done": False},
                {"task": "Complete HR Orientation & POSH/InfoSec training", "done": False},
                {"task": "Manager 30-60-90 day expectation 1:1", "done": False},
            ],
        }
    else:
        action_type = "hr_ticket"
        payload = {
            "employee_id": user.employee_id or f"USR-{user.id}",
            "subject": question[:100],
            "category": "policy_inquiry",
            "details": question,
        }

    draft = ActionRequest(
        user_id=user.id,
        conversation_id=conversation_id,
        action_type=action_type,
        payload_json=payload,
        status="draft",
    )
    db.add(draft)
    db.flush()
    return {
        "id": draft.id,
        "action_type": draft.action_type,
        "status": draft.status,
        "payload": draft.payload_json,
    }


def run_action_response_agent(
    state: AgentState,
    db: Session,
    user: User,
    conversation_id: int | None = None,
) -> dict:
    """Produce final answer, clarification prompt, HR escalation ticket, or action draft."""
    started = time.perf_counter()
    decision = state.get("decision", "ANSWER")
    question = state["question"]
    scoring_question = (
        state.get("normalized_query") or question
        if state.get("detected_language", "en") in {"hi", "mixed"}
        else question
    )
    detected_lang = state.get("detected_language", "en")
    is_greeting = bool(state.get("is_greeting", False))
    chunks = state.get("retrieved_chunks", [])
    web_results = state.get("web_results", [])
    ver = state.get("verification", {})
    suff = float(ver.get("sufficiency_score", 0.0))

    answer = ""
    citations: list[dict] = []
    clarify_options: list[str] = []
    action_draft: dict | None = None
    ticket_id: int | None = None

    if is_greeting:
        if detected_lang in {"hi", "mixed"}:
            answer = (
                "नमस्ते! मैं HR SAGE हूँ — Kestrel Systems की HR नीतियों (छुट्टी, यात्रा/रीइम्बर्समेंट, ऑनबोर्डिंग, WFH) "
                "के सत्यापित जवाब और HR ड्राफ्ट में आपकी मदद के लिए। बताइए, आपको क्या जानकारी चाहिए?"
            )
        else:
            answer = (
                "Hello! I am HR SAGE, your verified HR policy assistant for Kestrel Systems. "
                "Ask me about leave, reimbursements, onboarding, or WFH rules, and I will verify every answer from approved documents."
            )

    elif decision == "CLARIFY":
        answer = state.get("clarify_question") or (
            "Could you share your employment type (full-time or intern) and office location "
            "so I check the right policy?"
        )
        clarify_options = state.get("clarify_options", [])

    elif decision == "ESCALATE":
        citations = _build_citations(chunks, web_results, question, suff)
        if ver.get("has_conflict"):
            answer = (
                f"I found conflicting policy guidance and cannot give a single authoritative answer:\n\n"
                f"{ver.get('conflict_summary')}\n\n"
                "I have escalated this to HR for clarification."
            )
        elif ver.get("low_ocr_only"):
            answer = (
                "The only matching passage comes from a low-confidence scanned document, so I won't "
                "guess or state it as confirmed policy. I have escalated this to HR for verification."
            )
        else:
            answer = (
                "I couldn't find verified internal policy or official statutory guidance for this "
                "question, so I won't guess. I have escalated it to HR for review."
            )

        ticket = Ticket(
            user_id=user.id,
            subject=question[:120],
            question=question,
            status="open",
            evidence_json=citations,
            trace_json={"steps": state.get("trace_steps", [])},
        )
        db.add(ticket)
        db.flush()
        ticket_id = ticket.id
        record_audit(
            db,
            actor_user_id=user.id,
            action="ticket_escalated",
            target_type="ticket",
            target_id=ticket.id,
            details={"reason": "agent_safe_fallback", "has_conflict": ver.get("has_conflict", False)},
        )

    elif decision == "PREPARE_ACTION":
        answer_text, highlights = _synthesize_answer(
            scoring_question, chunks, web_results, state.get("user_context", {}), state.get("runtime_settings", {}), detected_language=detected_lang
        )
        citations = _build_citations(chunks, web_results, scoring_question, suff, highlights)
        act_type = state.get("action_type", "leave_request")
        if act_type == "none":
            act_type = "leave_request"
        action_draft = _build_action_draft(
            db, user, conversation_id, act_type, question, state.get("entities", {})
        )
        answer = (
            f"{answer_text}\n\n"
            "I have prepared a draft request below. Please review and confirm before submitting."
        ).strip()

    else:  # ANSWER
        answer, highlights = _synthesize_answer(
            scoring_question, chunks, web_results, state.get("user_context", {}), state.get("runtime_settings", {}), detected_language=detected_lang
        )
        citations = _build_citations(chunks, web_results, scoring_question, suff, highlights)

    trace = list(state.get("trace_steps", []))
    step = make_trace_step(
        step_number=len(trace) + 1,
        workflow_step="Act",
        agent_name="Action / Response Agent",
        summary=f"Produced {decision} response ({len(citations)} citations)",
        inputs={"decision": decision},
        outputs={
            "citation_count": len(citations),
            "escalated_ticket_id": ticket_id,
            "action_draft_id": action_draft["id"] if action_draft else None,
        },
        decision=decision,
        started_at=started,
    )
    trace.append(step)

    return {
        "answer": answer,
        "citations": citations,
        "clarify_options": clarify_options,
        "action_draft": action_draft,
        "escalated_ticket_id": ticket_id,
        "trace_steps": trace,
    }
