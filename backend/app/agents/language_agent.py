"""Language Detection Agent: identifies English/Hindi/mixed queries safely before routing."""

import re
import time
from typing import Any

from app.agents.state import AgentState, LanguageDetectionOut, make_trace_step
from app.llm.client import LLMClient

_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_LATIN_LETTER_RE = re.compile(r"[A-Za-z]")
_WORD_RE = re.compile(r"[A-Za-z]+|[\u0900-\u097F]+")

HINGLISH_FILLERS = {
    "kya", "kitne", "kitni", "kitna", "kaise", "kab", "kahan", "kaha", "hai", "hain",
    "hota", "hoti", "hote", "milega", "milegi", "milta", "milti", "milte", "milenge",
    "chahiye", "mera", "meri", "mere", "mujhe", "hum", "humko", "humara", "aap", "aapka",
    "kaun", "karna", "karne", "karni", "sakta", "sakti", "sakte", "batao", "bataiye",
    "batayein", "samjhao", "samjha", "baare", "bare", "liye", "lagti", "lagega", "agar",
    "nahi", "nhi", "kyu", "kyun", "iska", "iski", "uska", "wali", "wale", "wala", "din",
    "ke", "ki", "ka", "ko", "mein", "me", "se", "aur", "ya", "par", "pe",
}

HINGLISH_CONTENT = {
    "chutti", "chhutti", "chuttiya", "chuttiyan", "namaste", "namaskar",
    "dhanyawad", "shukriya", "naukri", "vetan", "paise", "rupaye", "bima", "kiraya",
}

_HINGLISH_MARKERS = HINGLISH_FILLERS | HINGLISH_CONTENT

_ENGLISH_POLICY_STOP_CHECK = {
    "annual", "leave", "sick", "casual", "maternity", "paternity", "bereavement",
    "cab", "airport", "travel", "reimbursement", "chair", "monitor", "stipend",
    "wfh", "remote", "onboarding", "shutdown", "epf", "epfo", "gratuity",
    "policy", "policies", "apply", "days", "week", "limit", "cap", "salary",
    "cafeteria", "lunch", "coupons", "insurance", "holiday",
}

_GREETING_EXACT = {
    "hi", "hello", "hey", "hii", "hola", "good morning", "good afternoon",
    "good evening", "namaste", "namaskar", "pranam", "thanks", "thank you",
    "नमस्ते", "नमस्कार", "प्रणाम", "हेलो", "हाय", "धन्यवाद", "शुक्रिया",
}

# Maps Hindi (Devanagari & common Hinglish) HR words -> English policy equivalents for RAG retrieval
_HI_TO_EN_HINTS: tuple[tuple[str, str], ...] = (
    ("हवाई अड्डा", "airport"),
    ("एयरपोर्ट", "airport"),
    ("घर से काम", "work from home wfh"),
    ("वर्क फ्रॉम होम", "work from home wfh"),
    ("मातृत्व", "maternity"),
    ("पितृत्व", "paternity"),
    ("शोक", "bereavement"),
    ("सालाना", "annual"),
    ("वार्षिक", "annual"),
    ("बीमारी", "sick"),
    ("छुट्टियां", "leave"),
    ("छुट्टियाँ", "leave"),
    ("छुट्टी", "leave"),
    ("अवकाश", "leave"),
    ("पेड लीव", "paid leave"),
    ("कैब", "cab"),
    ("टैक्सी", "cab"),
    ("यात्रा", "travel"),
    ("रिइम्बर्समेंट", "reimbursement"),
    ("प्रतिपूर्ति", "reimbursement"),
    ("सीमा", "cap limit"),
    ("लिमिट", "cap limit"),
    ("कुर्सी", "ergonomic chair"),
    ("मॉनिटर", "external monitor"),
    ("ईपीएफओ", "epfo statutory"),
    ("ईपीएफ", "epf statutory"),
    ("भविष्य निधि", "provident fund epf statutory"),
    ("ग्रेच्युटी", "gratuity statutory"),
    ("सरकारी", "government statutory"),
    ("शटडाउन", "shutdown"),
    ("बंद", "shutdown"),
    ("ऑनबोर्डिंग", "onboarding"),
    ("दस्तावेज", "documents checklist"),
    ("अप्लाई", "apply"),
    ("आवेदन", "apply"),
    ("फुल टाइम", "full-time"),
    ("फुल-टाइम", "full-time"),
    ("पूर्णकालिक", "full-time"),
    ("इंटर्न", "intern"),
    ("कर्मचारी", "employee"),
    ("chuttiyan", "leave"),
    ("chuttiya", "leave"),
    ("chhutti", "leave"),
    ("chutti", "leave"),
    ("saalana", "annual"),
    ("bimari", "sick"),
    ("yatra", "travel"),
    ("sarkari", "statutory government"),
    ("niyam", "policy rules"),
    ("paise", "reimbursement"),
    ("vetan", "salary"),
    ("bima", "medical insurance"),
    ("kiraya", "travel reimbursement"),
    ("ghar se kaam", "work from home wfh"),
    ("matritva", "maternity"),
    ("pitritva", "paternity"),
)


def _normalize_query_for_search(raw_text: str, detected_language: str) -> str:
    """Build clean English retrieval/verification text while preserving raw_query."""
    cleaned = " ".join(raw_text.strip().split())
    if not cleaned:
        return ""
    if detected_language == "en":
        return cleaned

    lowered = cleaned.lower()
    # Keep non-filler Latin words/numbers (e.g. 'paid', 'leaves', 'maternity', 'epfo')
    ascii_tokens: list[str] = []
    for tok in re.findall(r"[A-Za-z0-9-]+", lowered):
        if tok not in _HINGLISH_MARKERS and tok not in ascii_tokens:
            ascii_tokens.append(tok)

    hints: list[str] = []
    for src, target in _HI_TO_EN_HINTS:
        if src in lowered:
            for tok in target.split():
                if tok not in ascii_tokens and tok not in hints:
                    hints.append(tok)

    combined = ascii_tokens + hints
    if combined:
        return " ".join(combined)
    return cleaned


def _is_pure_greeting(text: str) -> bool:
    stripped = re.sub(r"[!.,।?]+", "", text.strip().lower())
    stripped = " ".join(stripped.split())
    if not stripped:
        return False
    if stripped in _GREETING_EXACT:
        return True
    words = stripped.split()
    if len(words) <= 3 and any(g in words for g in ("hi", "hello", "hey", "namaste", "namaskar", "नमस्ते", "हेलो", "हाय")):
        if not any(term in stripped for term in _ENGLISH_POLICY_STOP_CHECK) and not any(
            hi_term in stripped for hi_term, _ in _HI_TO_EN_HINTS
        ):
            return True
    return False


def _detect_deterministic(raw_text: str) -> dict[str, Any]:
    sample = (raw_text or "").strip()[:4000]
    tokens = _WORD_RE.findall(sample)
    dev_chars = len(_DEVANAGARI_RE.findall(sample))
    latin_chars = len(_LATIN_LETTER_RE.findall(sample))

    if not sample or (dev_chars == 0 and latin_chars == 0 and not any(c.isalnum() for c in sample)):
        return {
            "detected_language": "unknown",
            "confidence": 0.0,
            "detection_method": "fallback",
            "fallback_used": True,
            "error_code": "empty_or_non_textual_input",
            "is_greeting": False,
            "normalized_query": "",
        }

    is_greeting = _is_pure_greeting(sample)
    dev_words = [t for t in tokens if _DEVANAGARI_RE.search(t)]
    latin_words = [t.lower() for t in tokens if _LATIN_LETTER_RE.search(t)]

    if dev_chars > 0 and latin_chars == 0:
        conf = round(min(0.98, 0.80 + 0.02 * len(dev_words)), 2)
        lang = "hi"
        method = "script_heuristic"
    elif dev_chars > 0 and latin_chars > 0:
        lang = "mixed"
        conf = 0.86
        method = "script_heuristic"
    elif latin_words:
        hinglish_hits = [w for w in latin_words if w in _HINGLISH_MARKERS]
        en_policy_hits = [w for w in latin_words if w in _ENGLISH_POLICY_STOP_CHECK]
        if hinglish_hits and (en_policy_hits or len(latin_words) > len(hinglish_hits)):
            lang = "mixed"
            conf = 0.82
            method = "hinglish_lexical"
        elif len(hinglish_hits) >= 2:
            lang = "hi"
            conf = 0.84
            method = "hinglish_lexical"
        elif len(hinglish_hits) == 1 and is_greeting:
            lang = "hi"
            conf = 0.88
            method = "hinglish_lexical"
        else:
            lang = "en"
            conf = round(min(0.98, 0.86 + 0.015 * len(latin_words)), 2)
            method = "script_heuristic"
    else:
        lang = "unknown"
        conf = 0.35
        method = "fallback"

    return {
        "detected_language": lang,
        "confidence": conf,
        "detection_method": method,
        "fallback_used": method == "fallback",
        "error_code": "unrecognized_script" if method == "fallback" else None,
        "is_greeting": is_greeting,
        "normalized_query": _normalize_query_for_search(sample, lang),
    }


def detect_language_safely(question: str, provider: str | None = None) -> dict[str, Any]:
    """Detect English/Hindi/mixed language without raising exceptions or leaking secrets."""
    try:
        base = _detect_deterministic(question)
    except Exception:  # noqa: BLE001 — never propagate errors or secret details
        return {
            "detected_language": "en",
            "confidence": 0.0,
            "detection_method": "fallback",
            "fallback_used": True,
            "error_code": "detector_runtime_error",
            "is_greeting": False,
            "normalized_query": (question or "").strip(),
        }

    # Optional LLM verification only for non-greeting text when LLM key is configured
    if not base["fallback_used"] and not base["is_greeting"] and base["detected_language"] in {"mixed", "unknown"}:
        try:
            llm = LLMClient(provider=provider)
            if llm.is_configured():
                sys_prompt = (
                    "Classify the query language strictly as 'en', 'hi', 'mixed', or 'unknown'. "
                    "If Hindi or Hinglish, provide a concise English search-friendly normalized_query "
                    "without inventing any company rules."
                )
                usr_prompt = f"Query: {(question or '')[:400]}"
                llm_out = llm.generate_json(sys_prompt, usr_prompt, LanguageDetectionOut)
                if llm_out.detected_language == "unknown" and base["detected_language"] != "unknown":
                    raise ValueError("Refusing downgrade from valid script to unknown")
                base["detected_language"] = llm_out.detected_language
                base["confidence"] = round(float(llm_out.confidence), 2)
                base["detection_method"] = "llm_assisted"
                if llm_out.normalized_query.strip():
                    base["normalized_query"] = llm_out.normalized_query.strip()
        except Exception:  # noqa: BLE001 — graceful fallback on malformed LLM output or API failure
            base["fallback_used"] = True
            base["error_code"] = "llm_fallback_deterministic"

    # Guarantee final safe default language for downstream routing
    if base["detected_language"] == "unknown" and not base["normalized_query"]:
        base["normalized_query"] = (question or "").strip()
    return base


def run_language_detection_agent(state: AgentState) -> dict:
    """LangGraph preprocessing node detecting English, Hindi, mixed queries, and greetings."""
    started = time.perf_counter()
    raw_query = state.get("question", "")
    runtime = state.get("runtime_settings", {})

    try:
        res = detect_language_safely(raw_query, provider=runtime.get("llm_provider"))
    except Exception:  # noqa: BLE001 — outer defense-in-depth fallback
        res = {
            "detected_language": "en",
            "confidence": 0.0,
            "detection_method": "fallback",
            "fallback_used": True,
            "error_code": "agent_fallback",
            "is_greeting": False,
            "normalized_query": (raw_query or "").strip(),
        }

    lang = res["detected_language"]
    trace = list(state.get("trace_steps", []))
    summary = (
        f"Fallback to '{lang}' ({res['error_code']})"
        if res["fallback_used"] and res.get("error_code")
        else f"Detected language='{lang}' ({res['confidence']:.2f}, {res['detection_method']})"
        + (" [greeting]" if res["is_greeting"] else "")
    )
    step = make_trace_step(
        step_number=len(trace) + 1,
        workflow_step="Detect Language",
        agent_name="Language Agent",
        summary=summary,
        inputs={"query": (raw_query or "")[:160]},
        outputs={
            "detected_language": lang,
            "confidence": res["confidence"],
            "method": res["detection_method"],
            "fallback_used": res["fallback_used"],
            "error_code": res.get("error_code"),
            "is_greeting": res["is_greeting"],
        },
        scores={"language_confidence": res["confidence"]},
        decision="GREET" if res["is_greeting"] else "CONTINUE",
        started_at=started,
    )
    trace.append(step)

    return {
        "raw_query": raw_query,
        "detected_language": lang,
        "language_confidence": res["confidence"],
        "detection_method": res["detection_method"],
        "language_fallback_used": res["fallback_used"],
        "language_error": res.get("error_code"),
        "is_greeting": res["is_greeting"],
        "normalized_query": res["normalized_query"] or raw_query,
        "trace_steps": trace,
    }
