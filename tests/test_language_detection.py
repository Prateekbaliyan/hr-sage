"""Mocked unit, graph, and API tests for Question 10 Language-Detection Node (no live external APIs)."""

import json
from pathlib import Path
import sys

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from fastapi.testclient import TestClient  # noqa: E402
from app.agents import language_agent  # noqa: E402
from app.agents.graph import run_agent_workflow  # noqa: E402
from app.database import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Ticket, User  # noqa: E402


def _mock_policy_hit() -> dict:
    return {
        "chunk_id": "mock_leave_c1",
        "text": (
            "Section 2.1 - Annual Paid Leave\n"
            "Full-time employees are entitled to 22 working days of Annual Leave per calendar year."
        ),
        "metadata": {
            "chunk_id": "mock_leave_c1",
            "document_title": "Leave and Attendance Policy",
            "domain": "leave_attendance",
            "section": "Section 2.1 - Annual Paid Leave",
            "page": 1,
            "version": "v2",
            "effective_date": "2026-01-01",
            "status": "active",
            "access_level": "all",
            "ocr": False,
            "ocr_confidence": -1,
            "ocr_engine": "native",
        },
        "vector_score": 0.88,
        "bm25_score": 8.5,
        "rrf_score": 0.036,
    }


def test_unit_language_detection_english_hindi_mixed_and_boundaries(monkeypatch) -> None:
    """Verify deterministic English, Devanagari Hindi, Hinglish/mixed, partial, and empty bounds."""
    monkeypatch.setattr("app.agents.language_agent.LLMClient.is_configured", lambda self: False)

    en = language_agent.detect_language_safely("How many annual leave days do full-time employees get?")
    assert en["detected_language"] == "en"
    assert en["confidence"] >= 0.85
    assert en["is_greeting"] is False
    assert en["fallback_used"] is False

    hi = language_agent.detect_language_safely("फुल-टाइम कर्मचारी को सालाना कितनी छुट्टियां मिलती हैं?")
    assert hi["detected_language"] == "hi"
    assert hi["confidence"] >= 0.80
    assert "leave" in hi["normalized_query"].lower()
    assert "annual" in hi["normalized_query"].lower()

    mixed_script = language_agent.detect_language_safely("Annual leave कितने दिन की होती है?")
    assert mixed_script["detected_language"] == "mixed"
    assert "leave" in mixed_script["normalized_query"].lower()

    hinglish = language_agent.detect_language_safely("Maternity leave kitne weeks ki hoti hai?")
    assert hinglish["detected_language"] == "mixed"
    assert hinglish["is_greeting"] is False
    assert hinglish["normalized_query"] == "maternity leave weeks"

    hinglish_noun = language_agent.detect_language_safely("Maternity chutti kitne week ki hai?")
    assert hinglish_noun["detected_language"] == "mixed"
    assert hinglish_noun["normalized_query"] == "maternity week leave"

    paid_hinglish = language_agent.detect_language_safely("paid leaves ke baare me batao")
    assert paid_hinglish["detected_language"] == "mixed"
    assert paid_hinglish["normalized_query"] == "paid leaves"

    partial = language_agent.detect_language_safely("leave?")
    assert partial["detected_language"] == "en"
    assert partial["is_greeting"] is False

    for empty_case in ("", "   ", "??!!..."):
        res = language_agent.detect_language_safely(empty_case)
        assert res["detected_language"] == "unknown"
        assert res["fallback_used"] is True
        assert res["error_code"] == "empty_or_non_textual_input"

    long_res = language_agent.detect_language_safely("annual leave policy " * 600)
    assert long_res["detected_language"] == "en"
    assert long_res["confidence"] > 0.0


def test_unit_malformed_llm_and_failure_never_leak_secrets(monkeypatch) -> None:
    """Verify malformed LLM outputs and unexpected exceptions fail safely without leaking secrets."""
    fake_secret = "SECRET_GEMINI_TOKEN_998877"

    monkeypatch.setattr("app.agents.language_agent.LLMClient.is_configured", lambda self: True)

    def _bad_llm(*_args, **_kwargs):
        raise ValueError(f"Malformed JSON near key={fake_secret}")

    monkeypatch.setattr("app.agents.language_agent.LLMClient.generate_json", _bad_llm)

    res = language_agent.run_language_detection_agent(
        {"question": "Leave kitne din milta hai?", "trace_steps": [], "runtime_settings": {}}
    )
    serialized = json.dumps(res)
    assert res["language_fallback_used"] is True
    assert res["detected_language"] in {"mixed", "hi", "en"}
    assert fake_secret not in serialized

    def _boom(_text: str):
        raise RuntimeError(f"Fatal detector crash with {fake_secret}")

    monkeypatch.setattr("app.agents.language_agent._detect_deterministic", _boom)
    crash_res = language_agent.run_language_detection_agent(
        {"question": "What is sick leave?", "trace_steps": [], "runtime_settings": {}}
    )
    crash_serialized = json.dumps(crash_res)
    assert crash_res["detected_language"] == "en"
    assert crash_res["language_fallback_used"] is True
    assert crash_res["detection_method"] == "fallback"
    assert fake_secret not in crash_serialized


def test_graph_hindi_policy_web_fallback_and_greetings_mocked(monkeypatch) -> None:
    """Test full LangGraph workflow for Hindi policy, mocked web fallback, and greetings."""
    monkeypatch.setattr("app.llm.client.LLMClient.is_configured", lambda self: False)
    monkeypatch.setattr(
        "app.agents.retrieval_agent.hybrid_search",
        lambda **_kwargs: [_mock_policy_hit()],
    )

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == "aarav.employee@kestrel.demo").first()
        assert user is not None

        # 1. Hindi policy question -> retrieves mocked English policy chunk & cites cleanly
        hi_state = run_agent_workflow(
            question="फुल-टाइम कर्मचारी को सालाना कितनी छुट्टियां मिलती हैं?",
            user=user,
            db=db,
        )
        assert hi_state["detected_language"] == "hi"
        assert hi_state["decision"] == "ANSWER"
        assert "सत्यापित HR नीति के अनुसार" in hi_state["answer"]
        assert "फुल-टाइम कर्मचारियों को मिलता है" in hi_state["answer"]
        assert "22 working days" in hi_state["answer"]
        assert len(hi_state["citations"]) >= 1
        assert any(s["agent_name"] == "Language Agent" for s in hi_state["trace_steps"])

        # 1b. Hinglish mixed query -> normalizes cleanly AND responds in Hinglish style
        hinglish_state = run_agent_workflow(
            question="paid leaves ke baare me batao",
            user=user,
            db=db,
        )
        assert hinglish_state["detected_language"] == "mixed"
        assert hinglish_state["decision"] == "ANSWER"
        assert "Verified HR policy ke mutabik" in hinglish_state["answer"]
        assert "milti hai" in hinglish_state["answer"]
        assert "22 working days" in hinglish_state["answer"]

        # 2. Mocked Web Fallback on statutory question (no live Tavily/DDGS)
        monkeypatch.setattr("app.agents.retrieval_agent.hybrid_search", lambda **_kwargs: [])
        monkeypatch.setattr(
            "app.agents.graph.search_trusted_web",
            lambda *_args, **_kwargs: [
                {
                    "title": "EPFO Statutory Contribution Guidelines",
                    "url": "https://www.epfindia.gov.in/site_en/index.php",
                    "snippet": "Employer contribution is 12% under EPF scheme rules.",
                    "domain": "epfindia.gov.in",
                    "source_type": "External",
                }
            ],
        )
        web_state = run_agent_workflow(
            question="ईपीएफओ सरकारी नियम क्या हैं?",
            user=user,
            db=db,
        )
        assert web_state["detected_language"] == "hi"
        assert web_state["decision"] == "ANSWER"
        assert any(c["source_type"] == "External" for c in web_state["citations"])
        assert any(s["agent_name"] == "Web Search Tool" for s in web_state["trace_steps"])

        # 3. Greeting in Hindi, Hinglish & English -> style-matched reply without escalating HR ticket
        ticket_before = db.query(Ticket).count()
        greet_hi = run_agent_workflow(question="नमस्ते", user=user, db=db)
        greet_hinglish = run_agent_workflow(question="Namaste", user=user, db=db)
        greet_en = run_agent_workflow(question="Hello!", user=user, db=db)
        assert greet_hi["is_greeting"] is True and greet_hi["decision"] == "ANSWER"
        assert "नमस्ते! मैं HR SAGE हूँ" in greet_hi["answer"]
        assert greet_hinglish["is_greeting"] is True and greet_hinglish["decision"] == "ANSWER"
        assert "Namaste! Main HR SAGE hoon" in greet_hinglish["answer"]
        assert greet_en["is_greeting"] is True and greet_en["decision"] == "ANSWER"
        assert "Hello! I am HR SAGE" in greet_en["answer"]
        assert greet_hi["citations"] == [] and greet_hinglish["citations"] == [] and greet_en["citations"] == []
        assert db.query(Ticket).count() == ticket_before
    finally:
        db.rollback()
        db.close()


def test_api_stream_language_contracts_and_boundary_cases(monkeypatch) -> None:
    """Verify SSE /stream preserves existing contracts and handles empty/unauthenticated errors."""
    monkeypatch.setattr("app.llm.client.LLMClient.is_configured", lambda self: False)
    monkeypatch.setattr("app.routers.chat.index_unindexed_versions", lambda _db: 0)
    monkeypatch.setattr(
        "app.agents.retrieval_agent.hybrid_search",
        lambda **_kwargs: [_mock_policy_hit()],
    )

    with TestClient(app) as client:
        # Unauthenticated boundary -> 401
        unauth = client.post("/api/chat/conversations", json={"title": "Unauth"})
        assert unauth.status_code == 401

        login = client.post(
            "/api/auth/login",
            json={"email": "aarav.employee@kestrel.demo", "password": "DemoUser@2026"},
        )
        assert login.status_code == 200
        headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

        conv = client.post("/api/chat/conversations", headers=headers, json={"title": "Lang test"})
        assert conv.status_code == 200
        conv_id = conv.json()["id"]

        # Whitespace-only query boundary -> 400
        empty_res = client.post(
            f"/api/chat/conversations/{conv_id}/stream",
            headers=headers,
            json={"question": "   "},
        )
        assert empty_res.status_code == 400

        # Valid Hindi query over SSE -> complete payload preserves all required keys
        stream_res = client.post(
            f"/api/chat/conversations/{conv_id}/stream",
            headers=headers,
            json={"question": "सालाना पेड लीव कितने दिन की होती है?"},
        )
        assert stream_res.status_code == 200
        blocks = [b for b in stream_res.text.split("\n\n") if "event:" in b]
        complete_block = [b for b in blocks if b.startswith("event: complete")][-1]
        data_line = [ln for ln in complete_block.split("\n") if ln.startswith("data:")][0]
        payload = json.loads(data_line[5:].strip())

        msg = payload["message"]
        assert "22 working days" in msg["content"]
        assert msg["decision"] == "ANSWER"
        assert len(msg["citations_json"]) >= 1
        assert msg["trace_json"]["language"]["detected_language"] == "hi"
        assert any(s["agent_name"] == "Language Agent" for s in msg["trace_json"]["steps"])

        # Existing trace endpoint still works
        trace_res = client.get(f"/api/chat/messages/{msg['id']}/trace", headers=headers)
        assert trace_res.status_code == 200
        assert trace_res.json()["trace"]["language"]["detected_language"] == "hi"
