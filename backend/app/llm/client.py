"""Provider-agnostic LLM client wrapper supporting Groq and Google Gemini."""

import json
import logging
import re
from typing import TypeVar
import httpx
from pydantic import BaseModel, ValidationError

from app.config import get_settings

logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


class LLMUnavailableError(RuntimeError):
    """Raised when no valid API key is configured or the upstream LLM fails."""


def _extract_json_block(raw: str) -> str:
    """Strip markdown code fences if a provider wraps JSON in ```json ... ```."""
    cleaned = raw.strip()
    match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
    if match:
        return match.group(1)
    first = cleaned.find("{")
    last = cleaned.rfind("}")
    if first != -1 and last != -1 and last > first:
        return cleaned[first : last + 1]
    return cleaned


class LLMClient:
    """Thin, provider-agnostic LLM client with Pydantic JSON validation."""

    def __init__(self, provider: str | None = None):
        settings = get_settings()
        self.provider = (provider or settings.llm_provider or "groq").lower()
        self.groq_api_key = settings.groq_api_key.strip()
        self.groq_model = settings.groq_model
        self.gemini_api_key = settings.gemini_api_key.strip()
        self.gemini_model = settings.gemini_model

    def is_configured(self) -> bool:
        """Return True if the selected provider has an API key configured."""
        if self.provider == "gemini":
            return bool(self.gemini_api_key)
        return bool(self.groq_api_key)

    def _call_groq(self, system_prompt: str, user_prompt: str, json_mode: bool) -> str:
        if not self.groq_api_key:
            raise LLMUnavailableError("GROQ_API_KEY is not configured in .env")
        payload: dict = {
            "model": self.groq_model,
            "temperature": 0.1,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        with httpx.Client(timeout=30.0) as client:
            resp = client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {self.groq_api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
        return data["choices"][0]["message"]["content"]

    def _call_gemini(self, system_prompt: str, user_prompt: str, json_mode: bool) -> str:
        if not self.gemini_api_key:
            raise LLMUnavailableError("GEMINI_API_KEY is not configured in .env")
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self.gemini_model}:generateContent?key={self.gemini_api_key}"
        )
        gen_cfg: dict = {"temperature": 0.1}
        if json_mode:
            gen_cfg["responseMimeType"] = "application/json"
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": gen_cfg,
        }
        with httpx.Client(timeout=30.0) as client:
            resp = client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
        return data["candidates"][0]["content"]["parts"][0]["text"]

    def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        schema_cls: type[T],
    ) -> T:
        """Call the configured LLM in JSON mode and validate the output with Pydantic."""
        if not self.is_configured():
            raise LLMUnavailableError(f"No API key configured for provider '{self.provider}'")

        schema_hint = json.dumps(schema_cls.model_json_schema(), indent=2)
        enforced_system = (
            f"{system_prompt}\n\n"
            f"Return ONLY valid JSON matching this schema:\n{schema_hint}"
        )

        last_err: Exception | None = None
        for _ in range(2):
            try:
                raw = (
                    self._call_gemini(enforced_system, user_prompt, json_mode=True)
                    if self.provider == "gemini"
                    else self._call_groq(enforced_system, user_prompt, json_mode=True)
                )
                return schema_cls.model_validate_json(_extract_json_block(raw))
            except (httpx.HTTPError, KeyError, IndexError, ValidationError, ValueError) as exc:
                last_err = exc
                logger.warning("LLM JSON call attempt failed (%s)", exc)

        raise LLMUnavailableError(f"LLM failed to return valid JSON: {last_err}")
