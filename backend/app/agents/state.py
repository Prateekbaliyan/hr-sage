"""Shared typed state, structured LLM schemas, and trace step models for LangGraph."""

import time
from typing import Any, Literal, TypedDict
from pydantic import BaseModel, Field


class LanguageDetectionOut(BaseModel):
    """Structured output returned by Language Detection Agent."""

    detected_language: Literal["en", "hi", "mixed", "unknown"] = "en"
    confidence: float = Field(ge=0.0, le=1.0, default=0.9)
    is_greeting: bool = False
    normalized_query: str = ""


class QueryAnalysisOut(BaseModel):
    """Structured output returned by Query Agent."""

    intent: Literal["policy_question", "action_request", "statutory_question", "general"] = (
        "policy_question"
    )
    domain: Literal[
        "leave_attendance",
        "benefits_reimbursement",
        "onboarding",
        "company_procedures",
        "unknown",
    ] = "unknown"
    entities: dict[str, Any] = Field(default_factory=dict)
    missing_context: list[str] = Field(default_factory=list)
    clarify_question: str | None = None
    clarify_options: list[str] = Field(default_factory=list)
    reformulated_query: str = ""
    action_type: Literal["leave_request", "hr_ticket", "onboarding_checklist", "none"] = "none"


class VerificationOut(BaseModel):
    """Structured output returned by Verification Agent."""

    sufficiency_score: float = Field(ge=0.0, le=1.0)
    groundedness_score: float = Field(ge=0.0, le=1.0)
    has_conflict: bool = False
    conflict_summary: str | None = None
    recommended_decision: Literal[
        "ANSWER", "CLARIFY", "INVESTIGATE", "WEB_SEARCH", "ESCALATE", "PREPARE_ACTION"
    ] = "ANSWER"
    reasoning: str = ""


class SynthesisOut(BaseModel):
    """Structured cited answer returned by Action / Response Agent."""

    answer: str
    cited_chunk_ids: list[str] = Field(default_factory=list)
    highlighted_sentences: dict[str, str] = Field(default_factory=dict)


class AgentState(TypedDict, total=False):
    """Shared state passed across LangGraph nodes."""

    question: str
    user_context: dict[str, Any]
    runtime_settings: dict[str, Any]

    # Language Detection Agent outputs
    raw_query: str
    detected_language: str
    language_confidence: float
    detection_method: str
    language_fallback_used: bool
    language_error: str | None
    is_greeting: bool
    normalized_query: str

    # Query Agent outputs
    intent: str
    domain: str
    entities: dict[str, Any]
    missing_context: list[str]
    clarify_question: str | None
    clarify_options: list[str]
    search_query: str
    action_type: str

    # Retrieval & Investigation
    investigation_round: int
    searched_domains: list[str]
    retrieved_chunks: list[dict[str, Any]]
    web_results: list[dict[str, Any]]

    # Verification
    verification: dict[str, Any]

    # Agent Manager decision & Response
    decision: str
    answer: str
    citations: list[dict[str, Any]]
    action_draft: dict[str, Any] | None
    escalated_ticket_id: int | None

    # Execution Trace
    trace_steps: list[dict[str, Any]]


def make_trace_step(
    step_number: int,
    workflow_step: str,
    agent_name: str,
    summary: str,
    inputs: dict[str, Any],
    outputs: dict[str, Any],
    scores: dict[str, Any] | None = None,
    decision: str | None = None,
    started_at: float | None = None,
) -> dict[str, Any]:
    """Build a standardized execution trace step object (Section 10)."""
    duration_ms = round((time.perf_counter() - started_at) * 1000.0, 1) if started_at else 0.0
    return {
        "step_number": step_number,
        "workflow_step": workflow_step,
        "agent_name": agent_name,
        "summary": summary,
        "inputs": inputs,
        "outputs": outputs,
        "scores": scores or {},
        "decision": decision,
        "duration_ms": duration_ms,
    }
