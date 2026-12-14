/** Typed API client with JWT injection for HR SAGE. */

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";
const TOKEN_KEY = "hr_sage_token";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export interface UserProfile {
  id: number;
  email: string;
  full_name: string;
  role: "employee" | "hr" | "admin";
  employee_id: string | null;
  employment_type: string;
  location: string;
  job_title: string;
  is_active: boolean;
}

export interface DemoAccount {
  label: string;
  email: string;
  password: string;
  role: "employee" | "hr" | "admin";
  employment_type: string;
  location: string;
  job_title: string;
}

export interface DocumentVersion {
  id: number;
  document_id: number;
  version_label: string;
  file_name: string;
  file_type: string;
  effective_date: string;
  status: "active" | "superseded" | "draft";
  has_ocr: boolean;
  avg_ocr_confidence: number | null;
  is_indexed: boolean;
  created_at: string;
}

export interface PolicyDocument {
  id: number;
  title: string;
  domain: string;
  access_level: string;
  created_at: string;
  versions: DocumentVersion[];
}

export interface OcrPage {
  page_number: number;
  ocr: boolean;
  ocr_confidence: number | null;
  ocr_engine: string | null;
  char_count: number;
  text: string;
}

export interface OcrPreview {
  version_id: number;
  file_name: string;
  has_ocr: boolean;
  avg_ocr_confidence: number | null;
  low_ocr_warning: boolean;
  low_confidence_threshold: number;
  pages: OcrPage[];
}

export interface DocumentUploadResult {
  document_id: number;
  version_id: number;
  title: string;
  version_label: string;
  chunk_count: number;
  has_ocr: boolean;
  avg_ocr_confidence: number | null;
  low_ocr_warning: boolean;
  ocr_pages: OcrPage[];
}

export interface RetrievalHit {
  chunk_id: string;
  text: string;
  metadata: {
    document_title: string;
    domain: string;
    section: string;
    page: number;
    version: string;
    effective_date: string;
    status: string;
    access_level: string;
    ocr: boolean;
    ocr_confidence: number;
    ocr_engine: string;
  };
  vector_score: number;
  bm25_score: number;
  rrf_score: number;
}

export interface RetrievalDebugResponse {
  query: string;
  total_hits: number;
  hits: RetrievalHit[];
}

export interface AuditRecord {
  id: number;
  actor_user_id: number | null;
  action: string;
  target_type: string;
  target_id: string;
  details_json: Record<string, unknown> | null;
  created_at: string;
}

export interface CitationItem {
  chunk_id: string;
  document_name: string;
  version: string;
  section: string;
  page: number;
  effective_date: string;
  status: string;
  passage: string;
  highlighted_sentence: string;
  source_type: "Internal" | "External";
  sufficiency_score: number;
  ocr: boolean;
  ocr_confidence: number | null;
  url: string | null;
}

export interface TraceStep {
  step_number: number;
  workflow_step: string;
  agent_name: string;
  summary: string;
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown>;
  scores: Record<string, unknown>;
  decision: string | null;
  duration_ms: number;
}

export interface ChatMessage {
  id: number;
  conversation_id: number;
  sender: "user" | "assistant";
  content: string;
  decision: string | null;
  citations_json: CitationItem[] | null;
  trace_json: {
    steps: TraceStep[];
    verification?: Record<string, unknown>;
    decision?: string;
    language?: {
      detected_language: string;
      confidence: number;
      method: string;
      fallback_used?: boolean;
      is_greeting?: boolean;
    };
  } | null;
  clarify_options_json: string[] | null;
  action_draft_id: number | null;
  created_at: string;
}

export interface ConversationHeader {
  id: number;
  user_id: number;
  title: string;
  context_override_json: Record<string, string> | null;
  created_at: string;
  updated_at: string;
}

export interface ConversationDetail extends ConversationHeader {
  messages: ChatMessage[];
}

export interface TicketRecord {
  id: number;
  user_id: number;
  source_message_id: number | null;
  subject: string;
  question: string;
  status: string;
  evidence_json: CitationItem[] | null;
  trace_json: { steps?: TraceStep[] } | null;
  hr_reply: string | null;
  replied_by: number | null;
  flagged_policy_gap: boolean;
  created_at: string;
  updated_at?: string;
}

export interface InboxTicketRecord extends TicketRecord {
  requester_name: string;
  requester_role: string;
  requester_employment_type: string;
  requester_location: string;
}

export interface ActionRequestRecord {
  id: number;
  user_id: number;
  conversation_id: number | null;
  action_type: "leave_request" | "hr_ticket" | "onboarding_checklist";
  payload_json: Record<string, unknown>;
  status: "draft" | "confirmed" | "cancelled";
  external_ref_id: string | null;
  created_at: string;
  confirmed_at: string | null;
}

export interface PolicyDiffSection {
  section_heading: string;
  change_type: "added" | "removed" | "modified" | "unchanged";
  old_text: string;
  new_text: string;
  similarity?: number;
}

export interface PolicyDiffResponse {
  document_title: string;
  version_id: number;
  has_previous_version: boolean;
  previous_version_label: string | null;
  new_version_label: string;
  counts: { added: number; removed: number; modified: number; unchanged: number };
  plain_summary: string;
  flagged_conflicts: Array<{
    other_document: string;
    other_version: string;
    topic: string;
    detail: string;
  }>;
  sections: PolicyDiffSection[];
}

export interface FaqInsightsSummary {
  total_queries: number;
  escalated_count: number;
  escalation_rate: number;
  avg_sufficiency: number;
  top_topics: Array<{ domain: string; count: number; escalations: number }>;
  question_clusters: Array<{
    cluster: string;
    domain: string;
    sample_question: string;
    count: number;
    escalations: number;
    avg_sufficiency: number;
  }>;
  low_confidence_queries: Array<{
    question: string;
    domain: string;
    decision: string;
    sufficiency_score: number;
    escalated: boolean;
  }>;
  suggested_policy_gaps: Array<{
    topic: string;
    domain: string;
    reason: string;
    source: string;
  }>;
}

export interface SystemSettingsPayload {
  sufficiency_threshold: number;
  max_investigation_rounds: number;
  trusted_domains: string[];
  llm_provider: string;
  ocr_min_chars_per_page: number;
  ocr_dpi: number;
  ocr_language: string;
  ocr_low_confidence_threshold: number;
}

export async function streamChatTurn(
  convId: number,
  question: string,
  contextOverride: Record<string, string> | null,
  onTraceStep: (step: TraceStep) => void,
  onComplete: (payload: { message: ChatMessage; action_draft?: unknown; escalated_ticket_id?: number | null }) => void
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}/api/chat/conversations/${convId}/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ question, context_override: contextOverride }),
  });
  if (!res.ok || !res.body) {
    const errBody = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(errBody.detail || "Streaming failed");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      let eventName = "message";
      let dataLine = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) eventName = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLine += line.slice(5).trim();
      }
      if (!dataLine) continue;
      const parsed = JSON.parse(dataLine);
      if (eventName === "trace_step") {
        onTraceStep(parsed as TraceStep);
      } else if (eventName === "complete") {
        onComplete(parsed);
      } else if (eventName === "error") {
        throw new Error(parsed.detail || "Agent error");
      }
    }
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!headers.has("Content-Type") && init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(errBody.detail || `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

export async function fetchDocumentFile(
  versionId: number,
  fileName: string,
  inline: boolean = false
): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(
    `${API_BASE}/api/documents/versions/${versionId}/download?inline=${inline ? "true" : "false"}`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(errBody.detail || "Failed to fetch file");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  if (inline) {
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
