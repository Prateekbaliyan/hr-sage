"""Agent Manager: LangGraph StateGraph orchestrating all specialized agents."""

from collections.abc import Generator
import time
from langgraph.graph import END, START, StateGraph
from sqlalchemy.orm import Session

from app.agents.action_response_agent import run_action_response_agent
from app.agents.language_agent import run_language_detection_agent
from app.agents.query_agent import run_query_agent
from app.agents.retrieval_agent import run_retrieval_agent
from app.agents.state import AgentState, make_trace_step
from app.agents.verification_agent import run_verification_agent
from app.models import User
from app.settings_store import get_runtime_settings
from app.tools.web_search import search_trusted_web


def _investigate_node(state: AgentState) -> dict:
    """Autonomous Investigation node: reformulates query and broadens search across all domains."""
    started = time.perf_counter()
    next_round = int(state.get("investigation_round", 0)) + 1
    orig = state.get("normalized_query") or state["question"]
    reformulated = f"{orig} policy rules eligibility procedure allowance"
    trace = list(state.get("trace_steps", []))
    trace.append(
        make_trace_step(
            step_number=len(trace) + 1,
            workflow_step="Decide",
            agent_name="Agent Manager",
            summary=f"INVESTIGATE Round {next_round + 1}: broadening search across all policy domains",
            inputs={"previous_sufficiency": state.get("verification", {}).get("sufficiency_score", 0.0)},
            outputs={"reformulated_query": reformulated},
            decision="INVESTIGATE",
            started_at=started,
        )
    )
    return {
        "investigation_round": next_round,
        "search_query": reformulated,
        "trace_steps": trace,
    }


def _web_search_node(state: AgentState) -> dict:
    """Trusted Web Search node restricted strictly to allowlisted official domains."""
    started = time.perf_counter()
    runtime = state.get("runtime_settings", {})
    allowlist = runtime.get("trusted_domains")
    web_query = state.get("search_query") or state.get("normalized_query") or state["question"]
    web_hits = search_trusted_web(web_query, allowlist=allowlist, max_results=4)

    trace = list(state.get("trace_steps", []))
    trace.append(
        make_trace_step(
            step_number=len(trace) + 1,
            workflow_step="Retrieve",
            agent_name="Web Search Tool",
            summary=f"WEB_SEARCH (allowlisted): {len(web_hits)} external results found",
            inputs={"allowlist": allowlist},
            outputs={"domains": [h.get("domain") for h in web_hits]},
            decision="WEB_SEARCH",
            started_at=started,
        )
    )
    return {"web_results": web_hits, "trace_steps": trace}


def _route_after_language(state: AgentState) -> str:
    if state.get("is_greeting"):
        return "greeting_end"
    return "understand"


def _route_after_query(state: AgentState) -> str:
    if state.get("missing_context"):
        return "clarify_end"
    return "retrieve"


def _route_after_verification(state: AgentState) -> str:
    decision = state.get("decision", "ANSWER")
    if decision == "INVESTIGATE":
        return "investigate"
    if decision == "WEB_SEARCH":
        return "web_search"
    return "respond"


def build_agent_graph(db: Session, user: User, conversation_id: int | None = None):
    """Compile the LangGraph workflow bound to the authenticated user and DB session."""
    graph = StateGraph(AgentState)

    def _language_node(state: AgentState) -> dict:
        return run_language_detection_agent(state)

    def _greeting_prep(state: AgentState) -> dict:
        return {"decision": "ANSWER", "domain": "general"}

    def _query_node(state: AgentState) -> dict:
        return run_query_agent(state)

    def _clarify_prep(state: AgentState) -> dict:
        return {"decision": "CLARIFY"}

    def _retrieve_node(state: AgentState) -> dict:
        return run_retrieval_agent(state, user=user)

    def _verify_node(state: AgentState) -> dict:
        return run_verification_agent(state)

    def _respond_node(state: AgentState) -> dict:
        return run_action_response_agent(
            state, db=db, user=user, conversation_id=conversation_id
        )

    graph.add_node("language_detection", _language_node)
    graph.add_node("greeting_prep", _greeting_prep)
    graph.add_node("query_agent", _query_node)
    graph.add_node("clarify_prep", _clarify_prep)
    graph.add_node("retrieval_agent", _retrieve_node)
    graph.add_node("verification_agent", _verify_node)
    graph.add_node("investigate_step", _investigate_node)
    graph.add_node("web_search_step", _web_search_node)
    graph.add_node("action_response_agent", _respond_node)

    graph.add_edge(START, "language_detection")
    graph.add_conditional_edges(
        "language_detection",
        _route_after_language,
        {"greeting_end": "greeting_prep", "understand": "query_agent"},
    )
    graph.add_edge("greeting_prep", "action_response_agent")
    graph.add_conditional_edges(
        "query_agent",
        _route_after_query,
        {"clarify_end": "clarify_prep", "retrieve": "retrieval_agent"},
    )
    graph.add_edge("clarify_prep", "action_response_agent")
    graph.add_edge("retrieval_agent", "verification_agent")
    graph.add_conditional_edges(
        "verification_agent",
        _route_after_verification,
        {
            "investigate": "investigate_step",
            "web_search": "web_search_step",
            "respond": "action_response_agent",
        },
    )
    graph.add_edge("investigate_step", "retrieval_agent")
    graph.add_edge("web_search_step", "verification_agent")
    graph.add_edge("action_response_agent", END)

    return graph.compile()


def _initial_state(
    question: str,
    user: User,
    db: Session,
    context_override: dict | None = None,
) -> AgentState:
    runtime = get_runtime_settings(db)
    user_context = {
        "role": user.role,
        "employment_type": (context_override or {}).get("employment_type") or user.employment_type,
        "location": (context_override or {}).get("location") or user.location,
        "job_title": (context_override or {}).get("job_title") or user.job_title,
    }
    ask_step = make_trace_step(
        step_number=1,
        workflow_step="Ask",
        agent_name="Employee Desk",
        summary=f"Received inquiry ({user_context['employment_type']}, {user_context['location']})",
        inputs={"question": question[:160]},
        outputs={"context": user_context},
    )
    return {
        "question": question,
        "user_context": user_context,
        "runtime_settings": runtime,
        "trace_steps": [ask_step],
    }


def run_agent_workflow(
    question: str,
    user: User,
    db: Session,
    conversation_id: int | None = None,
    context_override: dict | None = None,
) -> dict:
    """Execute the full LangGraph workflow synchronously and return final state."""
    compiled = build_agent_graph(db=db, user=user, conversation_id=conversation_id)
    init = _initial_state(question, user, db, context_override)
    return compiled.invoke(init)


def stream_agent_workflow(
    question: str,
    user: User,
    db: Session,
    conversation_id: int | None = None,
    context_override: dict | None = None,
) -> Generator[tuple[str, dict], None, None]:
    """Stream trace steps live as LangGraph nodes complete, ending with final state."""
    compiled = build_agent_graph(db=db, user=user, conversation_id=conversation_id)
    init = _initial_state(question, user, db, context_override)

    # Emit initial Ask trace step immediately
    yield ("trace_step", init["trace_steps"][0])

    emitted_count = 1
    current_state: dict = dict(init)

    for chunk in compiled.stream(init, stream_mode="updates"):
        for _node_name, node_output in chunk.items():
            if not isinstance(node_output, dict):
                continue
            current_state.update(node_output)
            steps = current_state.get("trace_steps", [])
            while emitted_count < len(steps):
                yield ("trace_step", steps[emitted_count])
                emitted_count += 1

    yield ("final", current_state)
