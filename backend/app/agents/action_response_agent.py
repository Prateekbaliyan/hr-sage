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


_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")

# Grounded structural phrase localization (strictly preserves policy numbers, units, dates, citations)
_LOCALIZE_PHRASES: tuple[tuple[str, tuple[str, str]], ...] = (
    (r"\bFull-time employees are entitled to\b", ("फुल-टाइम कर्मचारियों को मिलता है", "Full-time employees ko milti hai")),
    (r"\bPermanent employees are entitled to\b", ("स्थायी कर्मचारियों को मिलता है", "Permanent employees ko milti hai")),
    (r"\bEmployees are entitled to\b", ("कर्मचारियों को मिलता है", "Employees ko milti hai")),
    (r"\bInterns are entitled to\b", ("इंटर्न को मिलता है", "Interns ko milta hai")),
    (r"\bare entitled to\b", ("को मिलता है", "ko milti hai")),
    (r"\bis entitled to\b", ("को मिलता है", "ko milta hai")),
    (r"\bare not eligible for\b", ("के लिए पात्र नहीं हैं", "ke liye eligible nahi hain")),
    (r"\bis not eligible for\b", ("के लिए पात्र नहीं है", "ke liye eligible nahi hai")),
    (r"\bare eligible for\b", ("के लिए पात्र हैं", "ke liye eligible hain")),
    (r"\bis eligible for\b", ("के लिए पात्र है", "ke liye eligible hai")),
    (r"\bis capped at\b", ("की अधिकतम सीमा है", "ki maximum limit hai")),
    (r"\bcapped at\b", ("अधिकतम सीमा", "maximum limit")),
    (r"\bper calendar year\b", ("प्रति कैलेंडर वर्ष", "har calendar year")),
    (r"\bper year\b", ("प्रति वर्ष", "har saal")),
    (r"\bper month\b", ("प्रति माह", "har mahine")),
    (r"\bper week\b", ("प्रति सप्ताह", "har hafte")),
    (r"\bper trip\b", ("प्रति यात्रा", "har trip par")),
    (r"\bworking days of\b", ("working days का", "working days ki")),
    (r"\bdays of\b", ("days का", "days ki")),
    (r"\brequires manager approval\b", ("के लिए मैनेजर की मंजूरी आवश्यक है", "ke liye manager approval zaroori hai")),
    (r"\bwith prior approval\b", ("पूर्व मंजूरी के साथ", "pehle approval ke saath")),
    (r"\bwith valid receipt\b", ("मान्य रसीद के साथ", "valid receipt ke saath")),
    (r"\bup to\b", ("अधिकतम", "maximum")),
)

_STYLE_COPY: dict[str, dict[str, str]] = {
    "en": {
        "greeting": (
            "Hello! I am HR SAGE, your verified HR policy assistant for Kestrel Systems. "
            "Ask me about leave, reimbursements, onboarding, or WFH rules, and I will verify every answer from approved documents."
        ),
        "answer_prefix": "",
        "additionally": "Additionally",
        "superseded": " (superseded)",
        "external_hdr": "External official reference (company policy always takes priority):",
        "action_suffix": "I have prepared a draft request below. Please review and confirm before submitting.",
        "clarify_fallback": "Could you share your employment type (full-time or intern) and office location so I check the right policy?",
        "conflict_hdr": "I found conflicting policy guidance and cannot give a single authoritative answer:",
        "conflict_ftr": "I have escalated this to HR for clarification.",
        "low_ocr": (
            "The only matching passage comes from a low-confidence scanned document, so I won't "
            "guess or state it as confirmed policy. I have escalated this to HR for verification."
        ),
        "not_found": (
            "I couldn't find verified internal policy or official statutory guidance for this "
            "question, so I won't guess. I have escalated it to HR for review."
        ),
    },
    "hi": {
        "greeting": (
            "नमस्ते! मैं HR SAGE हूँ — Kestrel Systems की HR नीतियों (छुट्टी, यात्रा/रीइम्बर्समेंट, ऑनबोर्डिंग, WFH) "
            "के सत्यापित जवाब और HR ड्राफ्ट में आपकी मदद के लिए। बताइए, आपको क्या जानकारी चाहिए?"
        ),
        "answer_prefix": "सत्यापित HR नीति के अनुसार:\n\n",
        "additionally": "इसके अतिरिक्त",
        "superseded": " (पुराना संस्करण)",
        "external_hdr": "बाहरी आधिकारिक संदर्भ (कंपनी की आंतरिक नीति हमेशा प्राथमिकता में रहेगी):",
        "action_suffix": "मैंने नीचे आपका ड्राफ्ट अनुरोध तैयार कर दिया है। सबमिट करने से पहले कृपया समीक्षा करें और पुष्टि करें।",
        "clarify_fallback": "कृपया अपना रोजगार प्रकार (फुल-टाइम या इंटर्न) और ऑफिस लोकेशन बताएं ताकि मैं सही नीति जांच सकूं?",
        "conflict_hdr": "मुझे नीतियों में विरोधाभासी निर्देश मिले हैं, इसलिए एक निश्चित उत्तर नहीं दे सकता:",
        "conflict_ftr": "स्पष्टीकरण के लिए मैंने इसे HR को एस्केलेट कर दिया है।",
        "low_ocr": (
            "मिलता हुआ अंश कम गुणवत्ता वाले स्कैन किए गए दस्तावेज़ से है, इसलिए मैं अनुमान लगाकर इसे पक्की नीति नहीं बताऊंगा। "
            "सत्यापन के लिए मैंने इसे HR को भेज दिया है।"
        ),
        "not_found": (
            "मुझे इस प्रश्न के लिए कोई सत्यापित आंतरिक नीति या आधिकारिक सरकारी मार्गदर्शन नहीं मिला, इसलिए मैं अनुमान नहीं लगाऊंगा। "
            "समीक्षा के लिए मैंने इसे HR को एस्केलेट कर दिया है।"
        ),
    },
    "hinglish": {
        "greeting": (
            "Namaste! Main HR SAGE hoon — Kestrel Systems ki verified HR policies (leave, travel/reimbursement, "
            "onboarding, WFH) ke jawab aur action drafts me aapki help ke liye. Bataiye, aapko kya jaankari chahiye?"
        ),
        "answer_prefix": "Verified HR policy ke mutabik:\n\n",
        "additionally": "Iske alawa",
        "superseded": " (purana version)",
        "external_hdr": "External official reference (company ki internal policy hamesha sabse upar rahegi):",
        "action_suffix": "Maine neeche aapka draft request ready kar diya hai. Submit karne se pehle review karke confirm kar dein.",
        "clarify_fallback": "Kya aap apna employment type (full-time ya intern) aur office location bata sakte hain taaki main sahi policy check kar sakoon?",
        "conflict_hdr": "Mujhe active policies me conflicting rules mile hain, isliye ek single final rule confirm nahi kar sakta:",
        "conflict_ftr": "Clear confirmation ke liye maine isey HR team ko escalate kar diya hai.",
        "low_ocr": (
            "Jo matching passage mila hai wo low-confidence scanned document se hai, isliye main guess karke confirmed rule nahi bataunga. "
            "Verification ke liye maine isey HR ko escalate kar diya hai."
        ),
        "not_found": (
            "Mujhe is question ke liye koi verified internal policy ya official government guidance nahi mili, isliye main guess nahi karunga. "
            "Review ke liye maine isey HR ko escalate kar diya hai."
        ),
    },
}


def _resolve_response_style(raw_question: str, detected_language: str) -> str:
    """Match output style ('en', 'hi', or 'hinglish') to the user's query script/language."""
    if detected_language not in {"hi", "mixed"}:
        return "en"
    if _DEVANAGARI_RE.search(raw_question or ""):
        return "hi"
    return "hinglish"


def _localize_grounded_sentence(sentence: str, style: str) -> str:
    """Apply lossless phrase localization while keeping verified policy facts & numbers intact."""
    if style == "en":
        return sentence
    idx = 0 if style == "hi" else 1
    localized = sentence
    for pattern, replacements in _LOCALIZE_PHRASES:
        localized = re.sub(pattern, replacements[idx], localized, flags=re.IGNORECASE)
    return localized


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
    response_style: str = "en",
) -> tuple[str, dict[str, str]]:
    llm = LLMClient(provider=runtime.get("llm_provider"))
    style_instruction = {
        "hi": "Write the response in clear Hindi (Devanagari script), while keeping exact policy numbers, units, and [Document Name, version, section, eff. date] citations intact.",
        "hinglish": "Write the response in clear, natural Romanized Hinglish (Hindi grammar written in English letters matching the user's style), while keeping exact policy numbers, units, and [Document Name, version, section, eff. date] citations intact.",
        "en": "Write the response in clear English, keeping policy terms and [Document Name, version, section, eff. date] citations exact.",
    }.get(response_style, "Write the response in clear English.")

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
            f"{style_instruction} "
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
    copy = _STYLE_COPY.get(response_style, _STYLE_COPY["en"])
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
        localized_lead = _localize_grounded_sentence(best, response_style)
        parts.append(
            f"{localized_lead} [{meta.get('document_title')}, {meta.get('version')}, "
            f"{meta.get('section')}, p.{meta.get('page')}, eff. {meta.get('effective_date')}]"
        )
        if len(active_first) > 1:
            second = active_first[1]
            s_meta = second["metadata"]
            s_best = _best_sentence(second["text"], question)
            if s_best != best:
                highlights[second["chunk_id"]] = s_best
                suffix = copy["superseded"] if s_meta.get("status") == "superseded" else ""
                localized_second = _localize_grounded_sentence(s_best, response_style)
                parts.append(
                    f"{copy['additionally']}{suffix}: {localized_second} [{s_meta.get('document_title')}, "
                    f"{s_meta.get('version')}, {s_meta.get('section')}, eff. {s_meta.get('effective_date')}]"
                )
    if web_results:
        ext_lines = [
            f"[External: {w.get('domain')}] {w.get('title')} — {_localize_grounded_sentence(w.get('snippet', '')[:220], response_style)}"
            for w in web_results[:2]
        ]
        parts.append(f"{copy['external_hdr']}\n" + "\n".join(ext_lines))
    joined = "\n\n".join(parts)
    if copy["answer_prefix"] and joined:
        joined = f"{copy['answer_prefix']}{joined}"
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
    raw_question = state.get("raw_query") or question
    response_style = _resolve_response_style(raw_question, detected_lang)
    copy = _STYLE_COPY.get(response_style, _STYLE_COPY["en"])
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
        answer = copy["greeting"]

    elif decision == "CLARIFY":
        answer = state.get("clarify_question") or copy["clarify_fallback"]
        clarify_options = state.get("clarify_options", [])

    elif decision == "ESCALATE":
        citations = _build_citations(chunks, web_results, question, suff)
        if ver.get("has_conflict"):
            answer = (
                f"{copy['conflict_hdr']}\n\n"
                f"{ver.get('conflict_summary')}\n\n"
                f"{copy['conflict_ftr']}"
            )
        elif ver.get("low_ocr_only"):
            answer = copy["low_ocr"]
        else:
            answer = copy["not_found"]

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
            scoring_question, chunks, web_results, state.get("user_context", {}), state.get("runtime_settings", {}), response_style=response_style
        )
        citations = _build_citations(chunks, web_results, scoring_question, suff, highlights)
        act_type = state.get("action_type", "leave_request")
        if act_type == "none":
            act_type = "leave_request"
        action_draft = _build_action_draft(
            db, user, conversation_id, act_type, question, state.get("entities", {})
        )
        answer = f"{answer_text}\n\n{copy['action_suffix']}".strip()

    else:  # ANSWER
        answer, highlights = _synthesize_answer(
            scoring_question, chunks, web_results, state.get("user_context", {}), state.get("runtime_settings", {}), response_style=response_style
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
