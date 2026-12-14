"""Query Agent: understands intent/domain, extracts entities, and detects missing context."""

import re
import time

from app.agents.registry import DOMAIN_REGISTRY
from app.agents.state import AgentState, QueryAnalysisOut, make_trace_step
from app.llm.client import LLMClient, LLMUnavailableError

_DOMAIN_KEYWORDS: dict[str, tuple[str, ...]] = {
    "leave_attendance": (
        "leave",
        "sick",
        "casual",
        "annual",
        "carry",
        "maternity",
        "paternity",
        "bereavement",
        "shutdown",
        "holiday",
        "wfh",
        "work from home",
        "remote",
        "attendance",
        "notice period",
    ),
    "benefits_reimbursement": (
        "medical",
        "insurance",
        "internet",
        "broadband",
        "travel",
        "hotel",
        "cab",
        "airport",
        "electric vehicle",
        "ev",
        "mileage",
        "chair",
        "monitor",
        "peripheral",
        "stipend",
        "cafeteria",
        "lunch",
        "reimbursement",
        "allowance",
    ),
    "onboarding": (
        "onboarding",
        "day 1",
        "day-1",
        "laptop",
        "sso",
        "mfa",
        "vpn",
        "nda",
        "week 1",
        "first week",
        "orientation",
    ),
    "company_procedures": (
        "grievance",
        "escalation",
        "sla",
        "code of conduct",
        "ethics",
        "harassment",
        "calibration",
        "retention bonus",
    ),
}

_STATUTORY_TERMS = (
    "epf",
    "epfo",
    "provident fund",
    "gratuity",
    "statutory",
    "income tax",
    "labour law",
    "labor law",
    "minimum wage",
    "maternity benefit act",
    "esic",
)

_ACTION_PATTERNS: list[tuple[str, str]] = [
    ("leave_request", r"\b(apply|request|book|submit|prepare|take)\b.*\bleave\b"),
    ("hr_ticket", r"\b(raise|open|create|submit|file)\b.*\b(ticket|grievance)\b"),
    ("onboarding_checklist", r"\b(prepare|create|generate|start|my)\b.*\bchecklist\b"),
]


def _heuristic_analyze(question: str, user_context: dict) -> QueryAnalysisOut:
    q_low = question.lower()

    # 1. Action intent
    action_type = "none"
    intent = "policy_question"
    for act, pattern in _ACTION_PATTERNS:
        if re.search(pattern, q_low):
            action_type = act
            intent = "action_request"
            break

    # 2. Statutory external question
    if intent != "action_request" and any(term in q_low for term in _STATUTORY_TERMS):
        intent = "statutory_question"

    # 3. Domain detection
    domain = "unknown"
    best_hits = 0
    for dom, kws in _DOMAIN_KEYWORDS.items():
        hits = sum(1 for kw in kws if kw in q_low)
        if hits > best_hits:
            best_hits = hits
            domain = dom

    # 4. Entity extraction
    entities: dict[str, str] = {}
    for ltype in ("annual", "sick", "casual", "maternity", "paternity", "bereavement"):
        if ltype in q_low:
            entities["leave_type"] = ltype
            break
    date_match = re.findall(r"\d{4}-\d{2}-\d{2}", question)
    if date_match:
        entities["dates"] = ", ".join(date_match)
    days_match = re.search(r"\b(\d+)\s+day", q_low)
    if days_match:
        entities["days"] = days_match.group(1)

    emp_type = (user_context.get("employment_type") or "").strip().lower()
    location = (user_context.get("location") or "").strip()

    # 5. Missing context check for role/employment-type-dependent policies
    missing_context: list[str] = []
    clarify_question: str | None = None
    clarify_options: list[str] = []

    needs_emp_type = any(
        w in q_low
        for w in ("am i eligible", "my leave", "how many leave", "internet reimbursement", "medical insurance", "wfh", "work from home")
    )
    mentions_tier = bool(re.search(r"\b(full[- ]time|intern|interns)\b", q_low))
    if needs_emp_type and not mentions_tier and emp_type in ("", "unspecified", "unknown"):
        missing_context.append("employment_type")
        clarify_question = (
            "Leave, WFH, and reimbursement rules depend on your employment type and office location. "
            "Which profile applies to you?"
        )
        clarify_options = [
            "I am Full-Time in Pune",
            "I am Full-Time in Bengaluru",
            "I am an Intern in Delhi",
        ]
    elif "work from home" in q_low or "wfh" in q_low or "remote" in q_low:
        if not location or location.lower() in ("unspecified", "unknown"):
            missing_context.append("location")
            clarify_question = "Remote work eligibility varies by office location. Which office are you based in?"
            clarify_options = ["Pune", "Delhi", "Bengaluru"]

    return QueryAnalysisOut(
        intent=intent,  # type: ignore[arg-type]
        domain=domain,  # type: ignore[arg-type]
        entities=entities,
        missing_context=missing_context,
        clarify_question=clarify_question,
        clarify_options=clarify_options,
        reformulated_query=question.strip(),
        action_type=action_type,  # type: ignore[arg-type]
    )


def run_query_agent(state: AgentState) -> dict:
    """Analyze the employee question, extract entities, and detect missing context."""
    started = time.perf_counter()
    raw_question = state["question"]
    question = state.get("normalized_query") or raw_question
    detected_lang = state.get("detected_language", "en")
    user_context = state.get("user_context", {})
    runtime = state.get("runtime_settings", {})

    # Start with deterministic heuristic baseline
    analysis = _heuristic_analyze(question, user_context)

    # Enhance with LLM if configured (sending ONLY non-PII context attributes)
    llm = LLMClient(provider=runtime.get("llm_provider"))
    if llm.is_configured():
        safe_ctx = {
            "role": user_context.get("role", "employee"),
            "employment_type": user_context.get("employment_type", "full_time"),
            "location": user_context.get("location", "Pune"),
            "job_title": user_context.get("job_title", "Employee"),
        }
        sys_prompt = (
            "You are the Query Agent for HR SAGE at Kestrel Systems Pvt. Ltd. "
            f"Available domains: {list(DOMAIN_REGISTRY.keys())}. "
            "Classify intent, domain, extract entities (leave_type, dates, days, location, employment_type), "
            "and detect missing_context ONLY if critical context like employment_type or location is 'unspecified' "
            "and required by the policy question."
        )
        usr_prompt = (
            f"Question ({detected_lang}): {raw_question}\n"
            f"Normalized query: {question}\n"
            f"Employee context (non-PII): {safe_ctx}"
        )
        try:
            llm_out = llm.generate_json(sys_prompt, usr_prompt, QueryAnalysisOut)
            # Keep deterministic missing_context safety if employment_type was explicitly unspecified
            if analysis.missing_context and not llm_out.missing_context:
                llm_out.missing_context = analysis.missing_context
                llm_out.clarify_question = analysis.clarify_question
                llm_out.clarify_options = analysis.clarify_options
            if analysis.action_type != "none" and llm_out.action_type == "none":
                llm_out.action_type = analysis.action_type
                llm_out.intent = "action_request"
            analysis = llm_out
        except LLMUnavailableError:
            pass

    trace = list(state.get("trace_steps", []))
    step = make_trace_step(
        step_number=len(trace) + 1,
        workflow_step="Understand",
        agent_name="Query Agent",
        summary=(
            f"intent={analysis.intent}, domain={analysis.domain}, "
            f"missing={analysis.missing_context or 'none'}"
        ),
        inputs={"question": raw_question[:160], "detected_language": detected_lang},
        outputs={
            "intent": analysis.intent,
            "domain": analysis.domain,
            "entities": analysis.entities,
            "missing_context": analysis.missing_context,
            "action_type": analysis.action_type,
        },
        decision="CLARIFY" if analysis.missing_context else "RETRIEVE",
        started_at=started,
    )
    trace.append(step)

    return {
        "intent": analysis.intent,
        "domain": analysis.domain,
        "entities": analysis.entities,
        "missing_context": analysis.missing_context,
        "clarify_question": analysis.clarify_question,
        "clarify_options": analysis.clarify_options,
        "search_query": analysis.reformulated_query or question,
        "action_type": analysis.action_type,
        "investigation_round": 0,
        "searched_domains": [],
        "retrieved_chunks": [],
        "web_results": [],
        "trace_steps": trace,
    }
