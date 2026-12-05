"""Central registries for HR domains, specialized agents, and HR actions (for easy extension)."""

DOMAIN_REGISTRY: dict[str, str] = {
    "leave_attendance": "Leave, attendance, holidays, shutdowns, and remote work rules.",
    "benefits_reimbursement": "Medical insurance, travel, cab caps, EV mileage, internet, and stipends.",
    "onboarding": "Day-1 documents, IT setup, SSO/MFA, and Week-1 onboarding checklist.",
    "company_procedures": "Code of conduct, WFH procedures, ticket SLAs, and grievance escalation.",
}

ACTION_REGISTRY: dict[str, str] = {
    "leave_request": "Submit a planned, casual, or sick leave request draft.",
    "hr_ticket": "Open an HR support ticket for policy exceptions or queries.",
    "onboarding_checklist": "Generate and track a first-week onboarding checklist.",
}

AGENT_REGISTRY: dict[str, str] = {
    "Query Agent": "Classifies intent/domain, extracts entities, detects missing context.",
    "Retrieval Agent": "Runs RBAC-filtered hybrid BM25 + semantic search with RRF.",
    "Verification Agent": "Checks source, date, version, OCR confidence, sufficiency, and conflicts.",
    "Action / Response Agent": "Writes cited answers, clarifying prompts, escalations, or drafts.",
}
