"""HRIS tool interface and MockHRISProvider for leave requests, HR tickets, and onboarding checklists."""

from abc import ABC, abstractmethod
import uuid


class HRISProvider(ABC):
    """Abstract HRIS connector so real Workday/Darwinbox APIs can replace the mock later."""

    @abstractmethod
    def submit_leave_request(self, payload: dict) -> str:
        """Submit an approved leave request draft and return an external reference ID."""

    @abstractmethod
    def submit_hr_ticket(self, payload: dict) -> str:
        """Submit an approved HR ticket draft and return an external reference ID."""

    @abstractmethod
    def submit_onboarding_checklist(self, payload: dict) -> str:
        """Register an approved onboarding checklist and return an external reference ID."""


class MockHRISProvider(HRISProvider):
    """Synthetic in-app HRIS mock returning deterministic-format reference IDs."""

    def submit_leave_request(self, payload: dict) -> str:
        return f"KSL-LV-{uuid.uuid4().hex[:6].upper()}"

    def submit_hr_ticket(self, payload: dict) -> str:
        return f"KSL-TK-{uuid.uuid4().hex[:6].upper()}"

    def submit_onboarding_checklist(self, payload: dict) -> str:
        return f"KSL-OB-{uuid.uuid4().hex[:6].upper()}"


def get_hris_provider() -> HRISProvider:
    """Factory returning the configured HRIS provider (mock by default)."""
    return MockHRISProvider()
