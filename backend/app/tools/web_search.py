"""Web search fallback strictly filtered to an allowlist of trusted official domains."""

from urllib.parse import urlparse
import httpx
from ddgs import DDGS

from app.config import get_settings


def is_domain_allowed(url: str, allowlist: list[str]) -> bool:
    """Return True if url's host matches or is a subdomain of an allowlisted domain."""
    try:
        host = (urlparse(url).hostname or "").lower()
    except ValueError:
        return False
    if not host:
        return False
    for domain in allowlist:
        d = domain.strip().lower().lstrip(".")
        if host == d or host.endswith(f".{d}"):
            return True
    return False


def _search_tavily(query: str, allowlist: list[str], api_key: str, max_results: int) -> list[dict]:
    with httpx.Client(timeout=15.0) as client:
        resp = client.post(
            "https://api.tavily.com/search",
            json={
                "api_key": api_key,
                "query": query,
                "include_domains": allowlist,
                "max_results": max_results,
            },
        )
        resp.raise_for_status()
        data = resp.json()
    results = []
    for item in data.get("results", []):
        url = item.get("url", "")
        if is_domain_allowed(url, allowlist):
            results.append(
                {
                    "title": item.get("title", "Official Source"),
                    "url": url,
                    "snippet": item.get("content", ""),
                    "domain": urlparse(url).hostname or "",
                    "source_type": "External",
                }
            )
    return results


def search_trusted_web(
    query: str,
    allowlist: list[str] | None = None,
    max_results: int = 5,
) -> list[dict]:
    """Search external sources using DuckDuckGo (or optional Tavily) restricted by allowlist."""
    settings = get_settings()
    domains = allowlist if allowlist is not None else settings.trusted_domain_list
    if not domains:
        return []

    if settings.tavily_api_key.strip():
        try:
            return _search_tavily(query, domains, settings.tavily_api_key.strip(), max_results)
        except httpx.HTTPError:
            pass

    site_filter = " OR ".join(f"site:{d}" for d in domains[:5])
    scoped_query = f"{query} ({site_filter})"
    hits: list[dict] = []
    try:
        with DDGS() as ddgs:
            raw = list(ddgs.text(scoped_query, max_results=max_results * 2))
    except Exception:  # noqa: BLE001 — degrade gracefully when offline or rate-limited
        return []

    for item in raw:
        url = item.get("href") or item.get("url") or ""
        if is_domain_allowed(url, domains):
            hits.append(
                {
                    "title": item.get("title", "Official Source"),
                    "url": url,
                    "snippet": item.get("body") or item.get("snippet") or "",
                    "domain": urlparse(url).hostname or "",
                    "source_type": "External",
                }
            )
        if len(hits) >= max_results:
            break
    return hits
