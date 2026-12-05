import { useEffect, useRef, useState } from "react";
import {
  ActionRequestRecord,
  apiFetch,
  ChatMessage,
  CitationItem,
  ConversationDetail,
  ConversationHeader,
  streamChatTurn,
  TicketRecord,
  TraceStep,
} from "../api/client";
import { useAuth } from "../context/AuthContext";
import { ActionDraftCard } from "../components/ActionDraftCard";
import { EvidenceDrawer } from "../components/EvidenceDrawer";
import { StampBadge, StampVariant } from "../components/StampBadge";
import { TraceTimeline } from "../components/TraceTimeline";

const STARTER_QUESTIONS = [
  "How many days of annual paid leave do full-time employees get?",
  "What is the airport cab reimbursement cap?",
  "Can I work from home 3 days a week from Delhi without manager approval?",
  "What is the current statutory EPF employer contribution under EPFO rules?",
  "Does Kestrel Systems reimburse cryptocurrency hardware wallets?",
  "Can I get cafeteria lunch coupons in Pune?",
  "Apply for 2 days of annual leave starting 2026-04-20",
];

function stampForDecision(decision: string | null): { label: string; variant: StampVariant } {
  switch (decision) {
    case "CLARIFY":
      return { label: "NEEDS CLARIFICATION", variant: "clarify" };
    case "ESCALATE":
      return { label: "ESCALATED TO HR", variant: "escalated" };
    case "PREPARE_ACTION":
      return { label: "ACTION DRAFT", variant: "verified" };
    default:
      return { label: "VERIFIED", variant: "verified" };
  }
}

export function ChatDeskPage() {
  const { user } = useAuth();

  const [conversations, setConversations] = useState<ConversationHeader[]>([]);
  const [activeConv, setActiveConv] = useState<ConversationDetail | null>(null);
  const [question, setQuestion] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [liveTrace, setLiveTrace] = useState<TraceStep[]>([]);
  const [expandedTraceIds, setExpandedTraceIds] = useState<Record<number, boolean>>({});
  const [activeCitations, setActiveCitations] = useState<CitationItem[]>([]);
  const [activeChunkId, setActiveChunkId] = useState<string | null>(null);
  const [escalatedMsgIds, setEscalatedMsgIds] = useState<Record<number, number>>({});
  const [draftsById, setDraftsById] = useState<Record<number, ActionRequestRecord>>({});
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Editable employee context chips
  const [empType, setEmpType] = useState(user?.employment_type || "full_time");
  const [location, setLocation] = useState(user?.location || "Pune");

  const empTypeRef = useRef(empType);
  const locationRef = useRef(location);
  const convRef = useRef<ConversationDetail | null>(activeConv);
  empTypeRef.current = empType;
  locationRef.current = location;
  convRef.current = activeConv;

  async function loadConversations(selectId?: number) {
    const list = await apiFetch<ConversationHeader[]>("/api/chat/conversations");
    setConversations(list);
    const targetId = selectId ?? list[0]?.id;
    if (targetId) {
      const detail = await apiFetch<ConversationDetail>(`/api/chat/conversations/${targetId}`);
      setActiveConv(detail);
      const lastAssistant = [...detail.messages].reverse().find((m) => m.sender === "assistant");
      setActiveCitations(lastAssistant?.citations_json ?? []);
      if (detail.context_override_json?.employment_type) {
        setEmpType(detail.context_override_json.employment_type);
      }
      if (detail.context_override_json?.location) {
        setLocation(detail.context_override_json.location);
      }
    }
  }

  async function loadMyDrafts() {
    const rows = await apiFetch<ActionRequestRecord[]>("/api/actions/my");
    const mapped: Record<number, ActionRequestRecord> = {};
    for (const r of rows) mapped[r.id] = r;
    setDraftsById(mapped);
  }

  useEffect(() => {
    loadConversations().catch((err) => setError(err instanceof Error ? err.message : "Failed to load desk"));
    loadMyDrafts().catch(() => {});
  }, []);

  // Listen for Demo Presenter runs, Command Palette asks, and keyboard shortcuts
  useEffect(() => {
    function onDemoStep(e: Event) {
      const detail = (e as CustomEvent<{ question: string; contextOverride?: Record<string, string> | null }>).detail;
      if (!detail?.question) return;
      const nextType = detail.contextOverride?.employment_type ?? empTypeRef.current;
      const nextLoc = detail.contextOverride?.location ?? locationRef.current;
      setEmpType(nextType);
      setLocation(nextLoc);
      setQuestion(detail.question);
      sendQuestion(detail.question, { employment_type: nextType, location: nextLoc });
    }
    function onAskQuestion(e: Event) {
      const detail = (e as CustomEvent<{ question: string }>).detail;
      if (!detail?.question) return;
      setQuestion(detail.question);
      sendQuestion(detail.question);
    }
    function onFocusChat() {
      inputRef.current?.focus();
    }
    function onToggleTrace() {
      const msgs = convRef.current?.messages ?? [];
      const lastAssistant = [...msgs].reverse().find((m) => m.sender === "assistant");
      if (lastAssistant) {
        setExpandedTraceIds((prev) => ({
          ...prev,
          [lastAssistant.id]: !prev[lastAssistant.id],
        }));
      }
    }

    window.addEventListener("hr-sage:run-demo-step", onDemoStep);
    window.addEventListener("hr-sage:ask-question", onAskQuestion);
    window.addEventListener("hr-sage:focus-chat", onFocusChat);
    window.addEventListener("hr-sage:toggle-trace", onToggleTrace);
    return () => {
      window.removeEventListener("hr-sage:run-demo-step", onDemoStep);
      window.removeEventListener("hr-sage:ask-question", onAskQuestion);
      window.removeEventListener("hr-sage:focus-chat", onFocusChat);
      window.removeEventListener("hr-sage:toggle-trace", onToggleTrace);
    };
  }, []);

  async function createNewConversation() {
    const created = await apiFetch<ConversationHeader>("/api/chat/conversations", {
      method: "POST",
      body: JSON.stringify({
        title: "New HR Inquiry",
        context_override: { employment_type: empType, location },
      }),
    });
    await loadConversations(created.id);
    setLiveTrace([]);
  }

  async function syncContextOverride(nextType: string, nextLoc: string) {
    setEmpType(nextType);
    setLocation(nextLoc);
    if (activeConv) {
      await apiFetch(`/api/chat/conversations/${activeConv.id}/context`, {
        method: "PATCH",
        body: JSON.stringify({ employment_type: nextType, location: nextLoc }),
      });
    }
  }

  async function sendQuestion(textToSend: string, override?: Record<string, string>) {
    const trimmed = textToSend.trim();
    if (!trimmed || streaming) return;

    setError(null);
    setStreaming(true);
    setLiveTrace([]);

    try {
      let convId = activeConv?.id;
      if (!convId) {
        const created = await apiFetch<ConversationHeader>("/api/chat/conversations", {
          method: "POST",
          body: JSON.stringify({
            title: trimmed.slice(0, 70),
            context_override: override ?? { employment_type: empType, location },
          }),
        });
        convId = created.id;
      }

      const optimisticUserMsg: ChatMessage = {
        id: Date.now(),
        conversation_id: convId,
        sender: "user",
        content: trimmed,
        decision: null,
        citations_json: null,
        trace_json: null,
        clarify_options_json: null,
        action_draft_id: null,
        created_at: new Date().toISOString(),
      };

      setActiveConv((prev) =>
        prev
          ? { ...prev, messages: [...prev.messages, optimisticUserMsg] }
          : {
              id: convId!,
              user_id: user?.id ?? 0,
              title: trimmed.slice(0, 70),
              context_override_json: override ?? { employment_type: empType, location },
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              messages: [optimisticUserMsg],
            }
      );
      setQuestion("");

      await streamChatTurn(
        convId,
        trimmed,
        override ?? { employment_type: empType, location },
        (step) => {
          setLiveTrace((prev) => [...prev, step]);
        },
        async (payload) => {
          setActiveCitations(payload.message.citations_json ?? []);
          setExpandedTraceIds((prev) => ({ ...prev, [payload.message.id]: true }));
          await Promise.all([loadConversations(convId), loadMyDrafts()]);
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to get response");
    } finally {
      setStreaming(false);
    }
  }

  async function handleClarifyReply(optionText: string) {
    const low = optionText.toLowerCase();
    let nextType = empType;
    let nextLoc = location;
    if (low.includes("intern")) nextType = "intern";
    else if (low.includes("full-time") || low.includes("full time")) nextType = "full_time";
    if (low.includes("pune")) nextLoc = "Pune";
    else if (low.includes("delhi")) nextLoc = "Delhi";
    else if (low.includes("bengaluru")) nextLoc = "Bengaluru";

    await syncContextOverride(nextType, nextLoc);
    const prevUserQuestion = [...(activeConv?.messages ?? [])]
      .reverse()
      .find((m) => m.sender === "user")?.content;
    await sendQuestion(
      prevUserQuestion ? `${prevUserQuestion} (${optionText})` : optionText,
      { employment_type: nextType, location: nextLoc }
    );
  }

  async function handleEscalateMessage(msgId: number) {
    try {
      const ticket = await apiFetch<TicketRecord>("/api/tickets/escalate", {
        method: "POST",
        body: JSON.stringify({ message_id: msgId }),
      });
      setEscalatedMsgIds((prev) => ({ ...prev, [msgId]: ticket.id }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Escalation failed");
    }
  }

  async function handleExportTrace(msgId: number) {
    const data = await apiFetch<Record<string, unknown>>(`/api/chat/messages/${msgId}/trace`);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hr-sage-trace-${msgId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="chat-desk-grid">
      {/* Center Ledger & Controls */}
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.75rem" }}>
          <div>
            <h1 style={{ fontSize: "1.75rem" }}>HR Policy Case Desk</h1>
            <p style={{ color: "var(--ink-muted)", marginTop: "0.15rem", marginBottom: 0 }}>
              Answers are verified against active Kestrel Systems policies before replying.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={createNewConversation}>
            + New Inquiry
          </button>
        </div>

        {/* Conversation switcher + Editable Context Chips */}
        <div
          className="paper-panel"
          style={{
            marginTop: "0.9rem",
            padding: "0.7rem 0.9rem",
            display: "flex",
            flexWrap: "wrap",
            gap: "0.75rem",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", flexWrap: "wrap" }}>
            <span className="font-mono" style={{ fontSize: "0.74rem", color: "var(--ink-muted)" }}>
              THREAD:
            </span>
            <select
              aria-label="Select conversation"
              className="input-field"
              style={{ width: "auto", maxWidth: "240px", padding: "0.28rem 0.5rem", fontSize: "0.84rem" }}
              value={activeConv?.id ?? ""}
              onChange={(e) => loadConversations(Number(e.target.value))}
            >
              {conversations.length === 0 && <option value="">New Thread</option>}
              {conversations.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
            <span className="font-mono" style={{ fontSize: "0.74rem", color: "var(--ink-muted)" }}>
              CONTEXT CHIPS:
            </span>
            <select
              aria-label="Employment type context"
              className="input-field"
              style={{ width: "auto", padding: "0.25rem 0.5rem", fontSize: "0.82rem" }}
              value={empType}
              onChange={(e) => syncContextOverride(e.target.value, location)}
            >
              <option value="full_time">Full-Time</option>
              <option value="intern">Intern</option>
              <option value="unspecified">Unspecified (test clarify)</option>
            </select>
            <select
              aria-label="Office location context"
              className="input-field"
              style={{ width: "auto", padding: "0.25rem 0.5rem", fontSize: "0.82rem" }}
              value={location}
              onChange={(e) => syncContextOverride(empType, e.target.value)}
            >
              <option value="Pune">Pune</option>
              <option value="Delhi">Delhi</option>
              <option value="Bengaluru">Bengaluru</option>
              <option value="unspecified">Unspecified</option>
            </select>
          </div>
        </div>

        <hr className="ledger-rule" />

        {/* Empty state with suggested starter questions */}
        {(!activeConv || activeConv.messages.length === 0) && !streaming && (
          <div className="paper-panel" style={{ marginBottom: "1.2rem" }}>
            <p style={{ marginTop: 0, color: "var(--ink-muted)" }}>
              No questions yet. Try asking about leave, reimbursements or your first week.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="btn"
                  style={{ fontSize: "0.82rem", padding: "0.35rem 0.65rem" }}
                  onClick={() => sendQuestion(q)}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Letter / Ledger Message Thread (no chat bubbles) */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1.15rem", maxWidth: "68ch" }}>
          {activeConv?.messages.map((msg) => {
            if (msg.sender === "user") {
              return (
                <div
                  key={msg.id}
                  style={{
                    borderLeft: "2px solid var(--border-hairline)",
                    paddingLeft: "0.85rem",
                    color: "var(--ink-muted)",
                  }}
                >
                  <div className="font-mono" style={{ fontSize: "0.72rem", textTransform: "uppercase" }}>
                    Employee Inquiry
                  </div>
                  <div style={{ color: "var(--ink-primary)", fontWeight: 500, marginTop: "0.15rem" }}>
                    {msg.content}
                  </div>
                </div>
              );
            }

            const stamp = stampForDecision(msg.decision);
            const suffScore =
              typeof msg.trace_json?.verification?.sufficiency_score === "number"
                ? (msg.trace_json.verification.sufficiency_score as number)
                : null;
            const citations = msg.citations_json ?? [];
            const isTraceOpen = Boolean(expandedTraceIds[msg.id]);

            return (
              <article
                key={msg.id}
                className="paper-panel"
                style={{ borderLeft: "3px solid var(--accent-primary)" }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
                  <div style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
                    <StampBadge label={stamp.label} variant={stamp.variant} />
                    {citations.some((c) => c.source_type === "External") && (
                      <StampBadge label="EXTERNAL SOURCE" variant="external" />
                    )}
                    {citations.some((c) => c.ocr) && <StampBadge label="SCANNED · OCR" variant="ocr" />}
                  </div>
                  <div style={{ display: "flex", gap: "0.4rem" }}>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: "0.22rem 0.55rem", fontSize: "0.76rem" }}
                      onClick={() =>
                        setExpandedTraceIds((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                      }
                    >
                      {isTraceOpen ? "Hide Trace" : "Show Trace"}
                    </button>
                    {citations.length > 0 && (
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: "0.22rem 0.55rem", fontSize: "0.76rem" }}
                        onClick={() => {
                          setActiveCitations(citations);
                          setActiveChunkId(citations[0].chunk_id);
                        }}
                      >
                        Citations ({citations.length})
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ marginTop: "0.7rem", whiteSpace: "pre-wrap" }}>{msg.content}</div>

                {/* Clickable inline citation pills */}
                {citations.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem", marginTop: "0.7rem" }}>
                    {citations.map((cit, idx) => (
                      <button
                        key={`${cit.chunk_id}-${idx}`}
                        type="button"
                        className="btn"
                        style={{ padding: "0.2rem 0.5rem", fontSize: "0.74rem" }}
                        onClick={() => {
                          setActiveCitations(citations);
                          setActiveChunkId(cit.chunk_id);
                        }}
                      >
                        [{idx + 1}] {cit.document_name} · {cit.section}
                      </button>
                    ))}
                  </div>
                )}

                {/* Smart clarification quick-reply chips */}
                {msg.clarify_options_json && msg.clarify_options_json.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem", marginTop: "0.8rem" }}>
                    {msg.clarify_options_json.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        className="btn btn-primary"
                        style={{ padding: "0.32rem 0.7rem", fontSize: "0.82rem" }}
                        onClick={() => handleClarifyReply(opt)}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}

                {/* HR Action Autopilot draft card (requires explicit confirmation) */}
                {msg.action_draft_id && draftsById[msg.action_draft_id] && (
                  <ActionDraftCard
                    draft={draftsById[msg.action_draft_id]}
                    onUpdated={(updated) =>
                      setDraftsById((prev) => ({ ...prev, [updated.id]: updated }))
                    }
                  />
                )}

                {/* Escalate to HR button on any answer */}
                <div style={{ marginTop: "0.75rem", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
                  {escalatedMsgIds[msg.id] ? (
                    <span className="font-mono" style={{ fontSize: "0.76rem", color: "var(--accent-terracotta)" }}>
                      Escalated as HR Ticket #{escalatedMsgIds[msg.id]}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ padding: "0.25rem 0.65rem", fontSize: "0.78rem" }}
                      onClick={() => handleEscalateMessage(msg.id)}
                    >
                      Escalate to HR
                    </button>
                  )}
                </div>

                {isTraceOpen && msg.trace_json?.steps && (
                  <TraceTimeline
                    steps={msg.trace_json.steps}
                    sufficiencyScore={suffScore}
                    onExportJson={() => handleExportTrace(msg.id)}
                  />
                )}
              </article>
            );
          })}

          {/* Live streaming execution trace while agent graph runs */}
          {streaming && (
            <div className="paper-panel" style={{ borderLeft: "3px solid var(--accent-mustard)" }}>
              <div className="font-mono" style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                Agents working — live execution trace...
              </div>
              <TraceTimeline steps={liveTrace} />
            </div>
          )}
        </div>

        {error && (
          <p role="alert" style={{ color: "var(--accent-terracotta)", marginTop: "0.8rem" }}>
            {error}
          </p>
        )}

        {/* Question input form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(question);
          }}
          style={{ marginTop: "1.25rem", maxWidth: "68ch", display: "flex", gap: "0.6rem" }}
        >
          <input
            ref={inputRef}
            type="text"
            className="input-field"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about leave, travel caps, WFH, onboarding, or statutory rules..."
            disabled={streaming}
          />
          <button type="submit" className="btn btn-primary" disabled={streaming || !question.trim()}>
            {streaming ? "Checking..." : "Ask"}
          </button>
        </form>
      </div>

      {/* Right Evidence Passport Drawer */}
      <div className="chat-evidence-col">
        <EvidenceDrawer citations={activeCitations} activeChunkId={activeChunkId} />
      </div>
    </div>
  );
}
