"""Pydantic request and response schemas."""

from datetime import datetime
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    """Email and password login payload."""

    email: str
    password: str


class UserOut(BaseModel):
    """Public user profile returned to authenticated clients."""

    id: int
    email: str
    full_name: str
    role: str
    employee_id: str | None = None
    employment_type: str
    location: str
    job_title: str
    is_active: bool

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    """JWT bearer token response paired with user profile."""

    access_token: str
    token_type: str = "bearer"
    user: UserOut


class DemoAccountOut(BaseModel):
    """Synthetic demo account chip metadata for the login screen."""

    label: str
    email: str
    password: str
    role: str
    employment_type: str
    location: str
    job_title: str


class DocumentVersionOut(BaseModel):
    """Serialized policy version metadata."""

    id: int
    document_id: int
    version_label: str
    file_name: str
    file_type: str
    effective_date: str
    status: str
    has_ocr: bool
    avg_ocr_confidence: float | None = None
    is_indexed: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class DocumentOut(BaseModel):
    """Policy document with its accessible versions."""

    id: int
    title: str
    domain: str
    access_level: str
    created_at: datetime
    versions: list[DocumentVersionOut] = Field(default_factory=list)

    model_config = {"from_attributes": True}


class OcrPageOut(BaseModel):
    """Per-page extracted text and OCR telemetry."""

    page_number: int
    ocr: bool
    ocr_confidence: float | None = None
    ocr_engine: str | None = None
    char_count: int
    text: str


class OcrPreviewResponse(BaseModel):
    """OCR preview payload for a DocumentVersion."""

    version_id: int
    file_name: str
    has_ocr: bool
    avg_ocr_confidence: float | None = None
    low_ocr_warning: bool
    low_confidence_threshold: float
    pages: list[OcrPageOut] = Field(default_factory=list)


class DocumentUploadResponse(BaseModel):
    """Result returned after uploading and indexing a new policy file."""

    document_id: int
    version_id: int
    title: str
    version_label: str
    chunk_count: int
    has_ocr: bool
    avg_ocr_confidence: float | None = None
    low_ocr_warning: bool
    ocr_pages: list[OcrPageOut] = Field(default_factory=list)


class RerunOcrRequest(BaseModel):
    """Parameters for re-running OCR on an existing DocumentVersion."""

    ocr_dpi: int = Field(default=300, ge=72, le=600)
    ocr_language: str = "eng"
    min_chars_per_page: int = Field(default=50, ge=0, le=500)


class VersionUpdateRequest(BaseModel):
    """Admin/HR update for version status or document access level."""

    status: str | None = None
    access_level: str | None = None


class RetrievalDebugRequest(BaseModel):
    """Query payload for Phase 2 retrieval debug endpoint."""

    query: str
    domain: str | None = None
    include_superseded: bool = False
    top_k: int = Field(default=8, ge=1, le=20)


class RetrievalHitOut(BaseModel):
    """Single ranked retrieval hit with hybrid score breakdown."""

    chunk_id: str
    text: str
    metadata: dict
    vector_score: float
    bm25_score: float
    rrf_score: float


class RetrievalDebugResponse(BaseModel):
    """Response for Phase 2 retrieval debug endpoint."""

    query: str
    total_hits: int
    hits: list[RetrievalHitOut]


class AuditLogOut(BaseModel):
    """Serialized audit log record."""

    id: int
    actor_user_id: int | None
    action: str
    target_type: str
    target_id: str
    details_json: dict | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ConversationCreate(BaseModel):
    """Create a new conversation thread."""

    title: str = "New HR Inquiry"
    context_override: dict | None = None


class ContextOverrideRequest(BaseModel):
    """Update editable employee context chips on a conversation."""

    employment_type: str | None = None
    location: str | None = None
    job_title: str | None = None


class MessageOut(BaseModel):
    """Serialized chat turn with citations, trace, clarify options, and action draft link."""

    id: int
    conversation_id: int
    sender: str
    content: str
    decision: str | None = None
    citations_json: list | None = None
    trace_json: dict | None = None
    clarify_options_json: list | None = None
    action_draft_id: int | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ConversationOut(BaseModel):
    """Conversation header."""

    id: int
    user_id: int
    title: str
    context_override_json: dict | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ConversationDetailOut(ConversationOut):
    """Conversation with ordered messages."""

    messages: list[MessageOut] = Field(default_factory=list)


class ChatAskRequest(BaseModel):
    """Employee question payload for SSE streaming."""

    question: str
    context_override: dict | None = None


class EscalateRequest(BaseModel):
    """Manual escalation from any chat answer to HR."""

    message_id: int
    subject: str | None = None
    note: str | None = None


class TicketOut(BaseModel):
    """Serialized HR escalation / support ticket."""

    id: int
    user_id: int
    source_message_id: int | None = None
    subject: str
    question: str
    status: str
    evidence_json: list | None = None
    trace_json: dict | None = None
    hr_reply: str | None = None
    replied_by: int | None = None
    flagged_policy_gap: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class InboxTicketOut(TicketOut):
    """HR inbox ticket enriched with requester role/location context."""

    requester_name: str = ""
    requester_role: str = ""
    requester_employment_type: str = ""
    requester_location: str = ""


class TicketReplyRequest(BaseModel):
    """HR reply payload for an escalated ticket."""

    reply: str
    flag_policy_gap: bool = False


class ActionDraftCreate(BaseModel):
    """Create a draft HR action."""

    action_type: str
    conversation_id: int | None = None
    payload: dict


class ActionDraftUpdate(BaseModel):
    """Update draft payload prior to confirmation."""

    payload: dict


class ActionRequestOut(BaseModel):
    """Serialized HR action draft or confirmed submission."""

    id: int
    user_id: int
    conversation_id: int | None = None
    action_type: str
    payload_json: dict
    status: str
    external_ref_id: str | None = None
    created_at: datetime
    confirmed_at: datetime | None = None

    model_config = {"from_attributes": True}


class UserCreate(BaseModel):
    """Admin request to create a synthetic user."""

    email: str
    password: str
    full_name: str
    role: str = "employee"
    employment_type: str = "full_time"
    location: str = "Pune"
    job_title: str = "Employee"


class UserUpdate(BaseModel):
    """Admin request to update user role, status, or attributes."""

    role: str | None = None
    employment_type: str | None = None
    location: str | None = None
    job_title: str | None = None
    is_active: bool | None = None


class SettingsPayload(BaseModel):
    """Runtime-configurable RAG, agent, web search, and OCR settings."""

    sufficiency_threshold: float = Field(ge=0.1, le=0.95)
    max_investigation_rounds: int = Field(ge=0, le=5)
    trusted_domains: list[str]
    llm_provider: str
    ocr_min_chars_per_page: int = Field(ge=0, le=500)
    ocr_dpi: int = Field(ge=72, le=600)
    ocr_language: str
    ocr_low_confidence_threshold: float = Field(ge=10.0, le=99.0)
