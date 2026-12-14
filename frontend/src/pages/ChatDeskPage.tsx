import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { FileDown, Pin, PinOff, Search } from "lucide-react";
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
import { showStampToast } from "../context/UiContext";
import { ActionDraftCard } from "../components/ActionDraftCard";
import { CaseFileExportModal } from "../components/CaseFileExportModal";
import { EvidenceDrawer } from "../components/EvidenceDrawer";
import { InkButton } from "../components/InkButton";
import { PaperSkeleton } from "../components/PaperSkeleton";
import { StampBadge, StampVariant } from "../components/StampBadge";
import { TraceTimeline } from "../components/TraceTimeline";
import { SPRING_SNAPPY, SPRING_SOFT, staggerContainer, paperLineVariant } from "../styles/motion";

const STARTER_QUESTIONS = [
  "How many days of annual paid leave do full-time employees get?",
  "What is the airport cab reimbursement cap?",
  "Can I work from home 3 days a week from Delhi without manager approval?",
  "What is the current statutory EPF employer contribution under EPFO rules?",
  "Does Kestrel Systems reimburse cryptocurrency hardware wallets?",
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
  const reduced = useReducedMotion();

  const [conversations, setConversations] = useState<ConversationHeader[]>([]);
  const [threadSearch, setThreadSearch] = useState("");
  const [pinnedIds, setPinnedIds] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("hr_sage_pinned_threads") || "[]");
    } catch {
      return [];
    }
  });
  const [activeConv, setActiveConv] = useState<ConversationDetail | null>(null);
  const [loadingConv, setLoadingConv] = useState(true);
  const [question, setQuestion] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [liveTrace, setLiveTrace] = useState<TraceStep[]>([]);
  const [expandedTraceIds, setExpandedTraceIds] = useState<Record<number, boolean>>({});
  const [activeCitations, setActiveCitations] = useState<CitationItem[]>([]);
  const [activeChunkId, setActiveChunkId] = useState<string | null>(null);
  const [showEvidence, setShowEvidence] = useState(true);
  const [escalatedMsgIds, setEscalatedMsgIds] = useState<Record<number, number>>({});
  const [draftsById, setDraftsById] = useState<Record<number, ActionRequestRecord>>({});
  const [error, setError] = useState<string | null>(null);

  // Typewriter reveal for newly completed message
  const [typingMsgId, setTypingMsgId] = useState<number | null>(null);
  const [typedChars, setTypedChars] = useState<number>(0);

  // Cursor Evidence Peek tooltip
  const [peekCitation, setPeekCitation] = useState<{ cit: CitationItem; x: number; y: number } | null>(null);

  // Case File Export Modal
  const [exportTarget, setExportTarget] = useState<{ question: string; message: ChatMessage } | null>(null);

  // Chosen clarification margin note
  const [clarifyNotes, setClarifyNotes] = useState<Record<number, string>>({});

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
    setLoadingConv(true);
    try {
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
    } finally {
      setLoadingConv(false);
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

  // Typewriter progression for newly completed assistant message
  useEffect(() => {
    if (typingMsgId === null || reduced) return;
    const msg = activeConv?.messages.find((m) => m.id === typingMsgId);
    if (!msg) return;
    if (typedChars >= msg.content.length) {
      setTypingMsgId(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setTypedChars((c) => Math.min(msg.content.length, c + 6));
    }, 14);
    return () => window.clearTimeout(timer);
  }, [typingMsgId, typedChars, activeConv, reduced]);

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
    function onToggleEvidence() {
      setShowEvidence((prev) => !prev);
    }

    window.addEventListener("hr-sage:run-demo-step", onDemoStep);
    window.addEventListener("hr-sage:ask-question", onAskQuestion);
    window.addEventListener("hr-sage:focus-chat", onFocusChat);
    window.addEventListener("hr-sage:toggle-trace", onToggleTrace);
    window.addEventListener("hr-sage:toggle-evidence", onToggleEvidence);
    return () => {
      window.removeEventListener("hr-sage:run-demo-step", onDemoStep);
      window.removeEventListener("hr-sage:ask-question", onAskQuestion);
      window.removeEventListener("hr-sage:focus-chat", onFocusChat);
      window.removeEventListener("hr-sage:toggle-trace", onToggleTrace);
      window.removeEventListener("hr-sage:toggle-evidence", onToggleEvidence);
    };
  }, []);

  function togglePin(convId: number) {
    setPinnedIds((prev) => {
      const next = prev.includes(convId) ? prev.filter((id) => id !== convId) : [convId, ...prev];
      localStorage.setItem("hr_sage_pinned_threads", JSON.stringify(next));
      return next;
    });
  }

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
          if (!reduced) {
            setTypingMsgId(payload.message.id);
            setTypedChars(0);
          }
          await Promise.all([loadConversations(convId), loadMyDrafts()]);
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to get response");
    } finally {
      setStreaming(false);
    }
  }

  async function handleClarifyReply(msgId: number, optionText: string) {
    setClarifyNotes((prev) => ({ ...prev, [msgId]: optionText }));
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
      showStampToast("ESCALATED", "escalated", `Ticket #${ticket.id} sent to HR Inbox`);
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

  const filteredConversations = [...conversations]
    .filter((c) => c.title.toLowerCase().includes(threadSearch.trim().toLowerCase()))
    .sort((a, b) => Number(pinnedIds.includes(b.id)) - Number(pinnedIds.includes(a.id)));

  function precedingQuestionFor(msgIndex: number): string {
    const msgs = activeConv?.messages ?? [];
    for (let i = msgIndex - 1; i >= 0; i--) {
      if (msgs[i].sender === "user") return msgs[i].content;
    }
    return "HR Policy Inquiry";
  }

  return (
    <div
      className="chat-desk-grid"
      style={!showEvidence ? { gridTemplateColumns: "minmax(0, 1fr)" } : undefined}
    >
      {/* Center Ledger & Controls */}
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.75rem" }}>
          <div>
            <h1 style={{ fontSize: "1.75rem" }}>HR Policy Case Desk</h1>
            <p style={{ color: "var(--ink-muted)", marginTop: "0.15rem", marginBottom: 0 }}>
              Answers are verified against active Kestrel Systems policies before replying.
            </p>
          </div>
          <div style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
            <button
              type="button"
              className="btn"
              onClick={() => setShowEvidence((v) => !v)}
              style={{ fontSize: "0.82rem" }}
            >
              {showEvidence ? "Hide Evidence (E)" : "Show Evidence (E)"}
            </button>
            <InkButton type="button" variant="primary" magnetic onClick={createNewConversation}>
              + New Inquiry
            </InkButton>
          </div>
        </div>

        {/* Searchable & Pinnable Thread Bar + Editable Context Chips */}
        <div
          className="paper-panel"
          style={{
            marginTop: "0.9rem",
            padding: "0.7rem 0.9rem",
            display: "flex",
            flexWrap: "wrap",
            gap: "0.65rem",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
              <Search size={13} style={{ position: "absolute", left: "0.45rem", color: "var(--ink-muted)" }} />
              <input
                type="text"
                aria-label="Search conversations"
                className="input-field"
                value={threadSearch}
                onChange={(e) => setThreadSearch(e.target.value)}
                placeholder="Filter threads..."
                style={{ width: "130px", padding: "0.24rem 0.45rem 0.24rem 1.55rem", fontSize: "0.78rem" }}
              />
            </div>

            <select
              aria-label="Select conversation"
              className="input-field"
              style={{ width: "auto", maxWidth: "220px", padding: "0.26rem 0.5rem", fontSize: "0.82rem" }}
              value={activeConv?.id ?? ""}
              onChange={(e) => loadConversations(Number(e.target.value))}
            >
              {filteredConversations.length === 0 && <option value="">New Thread</option>}
              {filteredConversations.map((c) => (
                <option key={c.id} value={c.id}>
                  {pinnedIds.includes(c.id) ? "★ " : ""}
                  {c.title}
                </option>
              ))}
            </select>

            {activeConv && (
              <button
                type="button"
                className="btn"
                aria-label="Pin or unpin thread"
                style={{ padding: "0.24rem 0.45rem", fontSize: "0.76rem" }}
                onClick={() => togglePin(activeConv.id)}
              >
                {pinnedIds.includes(activeConv.id) ? <PinOff size={13} /> : <Pin size={13} />}
              </button>
            )}
          </div>

          <div style={{ display: "flex", gap: "0.45rem", alignItems: "center", flexWrap: "wrap" }}>
            <span className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
              CONTEXT:
            </span>
            <select
              aria-label="Employment type context"
              className="input-field"
              style={{ width: "auto", padding: "0.24rem 0.45rem", fontSize: "0.8rem" }}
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
              style={{ width: "auto", padding: "0.24rem 0.45rem", fontSize: "0.8rem" }}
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

        {loadingConv && !activeConv && <PaperSkeleton lines={4} />}

        {/* Empty desk with sticky-note starters (click or drag into input) */}
        {!loadingConv && (!activeConv || activeConv.messages.length === 0) && !streaming && (
          <div className="paper-panel" style={{ marginBottom: "1.2rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.5rem" }}>
              <p style={{ marginTop: 0, color: "var(--ink-muted)" }}>
                No questions yet. Click or drag a sticky note into the inquiry box below.
              </p>
              <span className="handwritten-note">press / to type</span>
            </div>
            <motion.div
              variants={staggerContainer(0.05)}
              initial="hidden"
              animate="visible"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: "0.65rem",
              }}
            >
              {STARTER_QUESTIONS.map((q, i) => (
                <motion.button
                  key={q}
                  type="button"
                  variants={paperLineVariant}
                  draggable
                  onDragStart={(e) => {
                    (e as unknown as React.DragEvent).dataTransfer?.setData("text/plain", q);
                  }}
                  whileHover={reduced ? undefined : { y: -2, rotate: i % 2 === 0 ? -0.8 : 0.8 }}
                  transition={SPRING_SNAPPY}
                  className="sticky-note-card"
                  onClick={() => sendQuestion(q)}
                >
                  {q}
                </motion.button>
              ))}
            </motion.div>
          </div>
        )}

        {/* Letter / Ledger Message Thread */}
        <div
          aria-live="polite"
          style={{ display: "flex", flexDirection: "column", gap: "1.15rem", maxWidth: "68ch" }}
        >
          {activeConv?.messages.map((msg, msgIdx) => {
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
                  <div className="font-mono" style={{ fontSize: "0.7rem", textTransform: "uppercase" }}>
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
            const shownContent =
              typingMsgId === msg.id && !reduced
                ? msg.content.slice(0, typedChars)
                : msg.content;

            return (
              <motion.article
                key={msg.id}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={SPRING_SOFT}
                className="paper-panel"
                style={{ borderLeft: "3px solid var(--accent-primary)" }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
                  <div style={{ display: "flex", gap: "0.45rem", alignItems: "center", flexWrap: "wrap" }}>
                    <StampBadge label={stamp.label} variant={stamp.variant} />
                    {msg.trace_json?.language?.detected_language && (
                      <StampBadge
                        label={
                          msg.trace_json.language.fallback_used
                            ? "LANG · FALLBACK"
                            : `LANG · ${msg.trace_json.language.detected_language.toUpperCase()}`
                        }
                        variant={msg.trace_json.language.fallback_used ? "clarify" : "ocr"}
                        slam={false}
                      />
                    )}
                    {citations.some((c) => c.source_type === "External") && (
                      <StampBadge label="EXTERNAL SOURCE" variant="external" />
                    )}
                    {citations.some((c) => c.ocr) && <StampBadge label="SCANNED · OCR" variant="ocr" />}
                  </div>
                  <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: "0.22rem 0.55rem", fontSize: "0.74rem" }}
                      onClick={() =>
                        setExpandedTraceIds((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                      }
                    >
                      {isTraceOpen ? "Hide Trace" : "Show Trace"}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: "0.22rem 0.55rem", fontSize: "0.74rem" }}
                      onClick={() =>
                        setExportTarget({
                          question: precedingQuestionFor(msgIdx),
                          message: msg,
                        })
                      }
                    >
                      <FileDown size={13} />
                      <span>Export Case File</span>
                    </button>
                  </div>
                </div>

                <div style={{ marginTop: "0.75rem", whiteSpace: "pre-wrap" }}>
                  {shownContent}
                  {typingMsgId === msg.id && <span className="font-mono">▍</span>}
                </div>

                {/* Inline citation pills with cursor Evidence peek & click-to-open */}
                {citations.length > 0 && (
                  <motion.div
                    variants={staggerContainer(0.05)}
                    initial="hidden"
                    animate="visible"
                    style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem", marginTop: "0.75rem" }}
                  >
                    {citations.map((cit, idx) => (
                      <motion.button
                        key={`${cit.chunk_id}-${idx}`}
                        type="button"
                        variants={paperLineVariant}
                        className="btn"
                        style={{ padding: "0.2rem 0.5rem", fontSize: "0.74rem" }}
                        onMouseEnter={(e) =>
                          setPeekCitation({ cit, x: e.clientX + 12, y: e.clientY + 12 })
                        }
                        onMouseMove={(e) =>
                          setPeekCitation({ cit, x: e.clientX + 12, y: e.clientY + 12 })
                        }
                        onMouseLeave={() => setPeekCitation(null)}
                        onClick={() => {
                          setPeekCitation(null);
                          setShowEvidence(true);
                          setActiveCitations(citations);
                          setActiveChunkId(cit.chunk_id);
                        }}
                      >
                        <span className="font-mono" style={{ color: "var(--accent-primary)", fontWeight: 600 }}>
                          [{idx + 1}]
                        </span>
                        <span>
                          {cit.document_name} · {cit.section}
                        </span>
                      </motion.button>
                    ))}
                  </motion.div>
                )}

                {/* Staggered clarification quick-reply chips */}
                {msg.clarify_options_json && msg.clarify_options_json.length > 0 && (
                  <div style={{ marginTop: "0.8rem" }}>
                    <motion.div
                      variants={staggerContainer(0.06)}
                      initial="hidden"
                      animate="visible"
                      style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}
                    >
                      {msg.clarify_options_json.map((opt) => (
                        <motion.button
                          key={opt}
                          type="button"
                          variants={paperLineVariant}
                          className="btn btn-primary"
                          style={{ padding: "0.32rem 0.7rem", fontSize: "0.82rem" }}
                          onClick={() => handleClarifyReply(msg.id, opt)}
                        >
                          {opt}
                        </motion.button>
                      ))}
                    </motion.div>
                    {clarifyNotes[msg.id] && (
                      <div style={{ marginTop: "0.4rem" }}>
                        <span className="handwritten-note">selected: {clarifyNotes[msg.id]}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* HR Action Autopilot draft card */}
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
              </motion.article>
            );
          })}

          {/* Live streaming execution trace while agent graph runs */}
          {streaming && (
            <div className="paper-panel" style={{ borderLeft: "3px solid var(--accent-mustard)" }}>
              <div className="font-mono" style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                Agents working — live execution trace...
              </div>
              <TraceTimeline steps={liveTrace} liveStreaming />
            </div>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="paper-panel"
            style={{ marginTop: "0.85rem", borderLeft: "3px solid var(--accent-terracotta)", maxWidth: "68ch" }}
          >
            <p style={{ color: "var(--accent-terracotta)", margin: 0 }}>{error}</p>
          </div>
        )}

        {/* Question input form (accepts sticky-note drops) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(question);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const dropped = e.dataTransfer.getData("text/plain");
            if (dropped) {
              setQuestion(dropped);
              sendQuestion(dropped);
            }
          }}
          style={{ marginTop: "1.25rem", maxWidth: "68ch", display: "flex", gap: "0.6rem" }}
        >
          <input
            ref={inputRef}
            type="text"
            className="input-field"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about leave, travel caps, WFH, onboarding, or drop a sticky note..."
            disabled={streaming}
          />
          <InkButton type="submit" variant="primary" magnetic disabled={streaming || !question.trim()}>
            {streaming ? "Checking..." : "Ask"}
          </InkButton>
        </form>
      </div>

      {/* Right Evidence Passport Drawer */}
      {showEvidence && (
        <div className="chat-evidence-col">
          <EvidenceDrawer
            citations={activeCitations}
            activeChunkId={activeChunkId}
            onClose={() => setShowEvidence(false)}
          />
        </div>
      )}

      {/* Hover Evidence Peek Tooltip */}
      {peekCitation && (
        <div
          className="evidence-peek-tooltip"
          style={{
            left: Math.min(peekCitation.x, window.innerWidth - 320),
            top: Math.min(peekCitation.y, window.innerHeight - 160),
          }}
        >
          <div style={{ fontWeight: 600, fontSize: "0.84rem" }}>
            {peekCitation.cit.document_name} ({peekCitation.cit.version})
          </div>
          <div className="font-mono" style={{ fontSize: "0.7rem", color: "var(--ink-muted)", marginTop: "0.15rem" }}>
            {peekCitation.cit.section} · eff. {peekCitation.cit.effective_date}
          </div>
          <div style={{ fontSize: "0.78rem", marginTop: "0.35rem" }}>
            {peekCitation.cit.highlighted_sentence.slice(0, 140)}
            {peekCitation.cit.highlighted_sentence.length > 140 ? "..." : ""}
          </div>
        </div>
      )}

      {/* Report-Friendly Case File Export Modal */}
      {exportTarget && (
        <CaseFileExportModal
          question={exportTarget.question}
          message={exportTarget.message}
          onClose={() => setExportTarget(null)}
        />
      )}
    </div>
  );
}
