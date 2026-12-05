import { useEffect, useState } from "react";
import {
  DndContext,
  DragEndEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { apiFetch, InboxTicketRecord } from "../api/client";
import { showStampToast } from "../context/UiContext";
import { InkButton } from "../components/InkButton";
import { PaperSkeleton } from "../components/PaperSkeleton";
import { StampBadge } from "../components/StampBadge";
import { TraceTimeline } from "../components/TraceTimeline";
import { SPRING_SNAPPY } from "../styles/motion";

type BoardColumnKey = "open" | "flagged_gap" | "answered";

function DraggableTicketCard({
  ticket,
  canDrag,
  isSelected,
  onSelect,
}: {
  ticket: InboxTicketRecord;
  canDrag: boolean;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `ticket-${ticket.id}`,
    disabled: !canDrag,
    data: { ticket },
  });

  const style: React.CSSProperties = {
    textAlign: "left",
    cursor: canDrag ? "grab" : "pointer",
    padding: "0.75rem",
    opacity: isDragging ? 0.55 : 1,
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    borderLeft: isSelected ? "3px solid var(--accent-primary)" : "1px solid var(--border-hairline)",
    background: isSelected ? "var(--bg-inset)" : "var(--bg-surface)",
  };

  return (
    <div
      ref={setNodeRef}
      {...(canDrag ? listeners : {})}
      {...(canDrag ? attributes : {})}
      className="paper-panel"
      style={style}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: "0.4rem", alignItems: "center" }}>
        <span className="font-mono" style={{ fontSize: "0.72rem", fontWeight: 600 }}>
          #{ticket.id} · {ticket.requester_name}
        </span>
        <StampBadge
          label={ticket.status.toUpperCase()}
          variant={ticket.status === "answered" ? "verified" : ticket.flagged_policy_gap ? "clarify" : "escalated"}
          slam={false}
        />
      </div>
      <div style={{ fontSize: "0.86rem", fontWeight: 500, marginTop: "0.3rem" }}>{ticket.subject}</div>
      <div className="font-mono" style={{ fontSize: "0.7rem", color: "var(--ink-muted)", marginTop: "0.25rem" }}>
        {ticket.requester_employment_type} · {ticket.requester_location}
      </div>
    </div>
  );
}

function BoardColumn({
  id,
  title,
  hint,
  tickets,
  selectedId,
  onSelect,
}: {
  id: BoardColumnKey;
  title: string;
  hint: string;
  tickets: InboxTicketRecord[];
  selectedId: number | null;
  onSelect: (t: InboxTicketRecord) => void;
}) {
  const { isOver, setNodeRef } = useDroppable({ id });

  return (
    <section
      ref={setNodeRef}
      className="paper-panel"
      style={{
        minHeight: "280px",
        background: isOver
          ? "color-mix(in srgb, var(--accent-primary) 7%, var(--bg-paper))"
          : "var(--bg-paper)",
        borderStyle: isOver ? "dashed" : "solid",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "0.55rem" }}>
        <strong style={{ fontSize: "0.95rem" }}>{title}</strong>
        <span className="font-mono" style={{ fontSize: "0.74rem", color: "var(--ink-muted)" }}>
          {tickets.length}
        </span>
      </div>
      <div className="font-mono" style={{ fontSize: "0.68rem", color: "var(--ink-muted)", marginBottom: "0.65rem" }}>
        {hint}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
        {tickets.length === 0 ? (
          <div style={{ fontSize: "0.82rem", color: "var(--ink-muted)", padding: "0.5rem 0" }}>
            No tickets here.
          </div>
        ) : (
          tickets.map((t) => (
            <DraggableTicketCard
              key={t.id}
              ticket={t}
              canDrag={t.status !== "answered"}
              isSelected={t.id === selectedId}
              onSelect={() => onSelect(t)}
            />
          ))
        )}
      </div>
    </section>
  );
}

export function EscalationInboxPage() {
  const [tickets, setTickets] = useState<InboxTicketRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState("");
  const [flagGapOnReply, setFlagGapOnReply] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reduced = useReducedMotion();

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  async function loadInbox(keepSelected?: number) {
    setLoading(true);
    setError(null);
    try {
      const list = await apiFetch<InboxTicketRecord[]>("/api/tickets/inbox");
      setTickets(list);
      if (keepSelected !== undefined) {
        setSelectedId(keepSelected);
        const found = list.find((t) => t.id === keepSelected);
        setReplyText(found?.hr_reply ?? "");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load HR inbox");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadInbox();
  }, []);

  const selected = tickets.find((t) => t.id === selectedId) ?? null;

  async function handleReply() {
    if (!selected || !replyText.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/tickets/${selected.id}/reply`, {
        method: "POST",
        body: JSON.stringify({ reply: replyText, flag_policy_gap: flagGapOnReply }),
      });
      showStampToast("ANSWERED", "verified", `Reply sent for Ticket #${selected.id}`);
      await loadInbox(selected.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reply failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleFlagGap(ticketId: number) {
    try {
      await apiFetch(`/api/tickets/${ticketId}/flag-gap`, { method: "POST" });
      showStampToast("UPDATED", "clarify", `Policy gap flag toggled on #${ticketId}`);
      await loadInbox(selectedId ?? undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Flag failed");
    }
  }

  function handleDragEnd(event: DragEndEvent) {
    const ticket = event.active.data.current?.ticket as InboxTicketRecord | undefined;
    const dest = event.over?.id as BoardColumnKey | undefined;
    if (!ticket || !dest) return;

    const currentCol: BoardColumnKey =
      ticket.status === "answered"
        ? "answered"
        : ticket.flagged_policy_gap || ticket.status === "flagged_gap"
        ? "flagged_gap"
        : "open";
    if (dest === currentCol) return;

    // Supported API transitions only:
    // 1. open <-> flagged_gap calls POST /api/tickets/{id}/flag-gap
    if ((currentCol === "open" && dest === "flagged_gap") || (currentCol === "flagged_gap" && dest === "open")) {
      handleToggleFlagGap(ticket.id);
      return;
    }

    // 2. Dropping onto 'answered' opens the Case-File Reply Drawer (API requires a reply text)
    if (dest === "answered") {
      setSelectedId(ticket.id);
      setReplyText(ticket.hr_reply ?? "");
      showStampToast("REPLY REQUIRED", "clarify", "Write your HR reply in the slide-in panel to mark Answered.");
    }
  }

  const openTickets = tickets.filter((t) => t.status === "open" && !t.flagged_policy_gap);
  const gapTickets = tickets.filter((t) => t.status !== "answered" && (t.flagged_policy_gap || t.status === "flagged_gap"));
  const answeredTickets = tickets.filter((t) => t.status === "answered");

  return (
    <div>
      <h1 style={{ fontSize: "1.75rem" }}>HR Escalation Board</h1>
      <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
        Drag open inquiries to Flagged Gap (or into Answered to compose an HR reply). Click any card to inspect evidence and trace.
      </p>

      <hr className="ledger-rule" />

      {loading && <PaperSkeleton lines={5} />}
      {error && (
        <div role="alert" className="paper-panel" style={{ borderLeft: "3px solid var(--accent-terracotta)", marginBottom: "1rem" }}>
          <p style={{ color: "var(--accent-terracotta)", margin: 0 }}>{error}</p>
          <button type="button" className="btn" style={{ marginTop: "0.5rem" }} onClick={() => loadInbox()}>
            Retry
          </button>
        </div>
      )}

      {!loading && !error && (
        <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "1rem", alignItems: "start" }}>
            <BoardColumn
              id="open"
              title="Open Inquiries"
              hint="Drag to Flagged Gap or click to inspect"
              tickets={openTickets}
              selectedId={selectedId}
              onSelect={(t) => {
                setSelectedId(t.id);
                setReplyText(t.hr_reply ?? "");
              }}
            />
            <BoardColumn
              id="flagged_gap"
              title="Flagged Policy Gaps"
              hint="Feeds FAQ Insights · drag back to Open to unflag"
              tickets={gapTickets}
              selectedId={selectedId}
              onSelect={(t) => {
                setSelectedId(t.id);
                setReplyText(t.hr_reply ?? "");
              }}
            />
            <BoardColumn
              id="answered"
              title="Answered"
              hint="Drop a ticket here to open reply composer"
              tickets={answeredTickets}
              selectedId={selectedId}
              onSelect={(t) => {
                setSelectedId(t.id);
                setReplyText(t.hr_reply ?? "");
              }}
            />
          </div>
        </DndContext>
      )}

      {/* Slide-in Case-File Inspector Drawer */}
      <AnimatePresence>
        {selected && (
          <motion.div
            className="cmdk-backdrop"
            style={{ justifyContent: "flex-end", padding: 0, alignItems: "stretch" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedId(null)}
          >
            <motion.aside
              aria-label={`Ticket #${selected.id} Case File`}
              className="paper-panel"
              initial={reduced ? { opacity: 0 } : { x: 380 }}
              animate={{ x: 0 }}
              exit={reduced ? { opacity: 0 } : { x: 380 }}
              transition={SPRING_SNAPPY}
              style={{
                width: "min(620px, 100vw)",
                height: "100vh",
                overflowY: "auto",
                borderRadius: 0,
                padding: "1.4rem",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                <div>
                  <h2 style={{ fontSize: "1.3rem" }}>Case File · Ticket #{selected.id}</h2>
                  <div className="font-mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                    {selected.requester_name} ({selected.requester_employment_type}, {selected.requester_location})
                  </div>
                </div>
                <button type="button" className="btn" aria-label="Close case drawer" onClick={() => setSelectedId(null)}>
                  <X size={14} />
                </button>
              </div>

              <div style={{ marginTop: "0.75rem", display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
                <button type="button" className="btn" onClick={() => handleToggleFlagGap(selected.id)}>
                  {selected.flagged_policy_gap ? "Unflag Policy Gap" : "Add to FAQ / Flag Policy Gap"}
                </button>
              </div>

              <div style={{ marginTop: "0.85rem", padding: "0.8rem", background: "var(--bg-paper)", borderRadius: "var(--radius-sm)" }}>
                <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                  ORIGINAL QUESTION
                </div>
                <div style={{ marginTop: "0.25rem", whiteSpace: "pre-wrap" }}>{selected.question}</div>
              </div>

              {selected.evidence_json && selected.evidence_json.length > 0 && (
                <div style={{ marginTop: "0.9rem" }}>
                  <div className="font-mono" style={{ fontSize: "0.74rem", fontWeight: 600 }}>
                    RETRIEVED EVIDENCE ({selected.evidence_json.length})
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem", marginTop: "0.4rem" }}>
                    {selected.evidence_json.map((cit, i) => (
                      <div key={i} style={{ fontSize: "0.84rem", borderLeft: "2px solid var(--border-hairline)", paddingLeft: "0.65rem" }}>
                        <strong>{cit.document_name}</strong> ({cit.version}, {cit.section}) — {cit.highlighted_sentence}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selected.trace_json?.steps && selected.trace_json.steps.length > 0 && (
                <TraceTimeline steps={selected.trace_json.steps} />
              )}

              <hr className="ledger-rule" />

              <div>
                <label style={{ display: "block", fontSize: "0.84rem", fontWeight: 600, marginBottom: "0.35rem" }}>
                  HR Reply to Employee
                </label>
                <textarea
                  rows={4}
                  className="input-field"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a clear policy guidance reply..."
                />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "0.65rem", flexWrap: "wrap", gap: "0.5rem" }}>
                  <label style={{ fontSize: "0.84rem", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                    <input
                      type="checkbox"
                      checked={flagGapOnReply}
                      onChange={(e) => setFlagGapOnReply(e.target.checked)}
                    />
                    Also flag as Policy Gap
                  </label>
                  <InkButton
                    type="button"
                    variant="primary"
                    disabled={saving || !replyText.trim()}
                    onClick={handleReply}
                  >
                    {saving ? "Sending..." : "Send HR Reply"}
                  </InkButton>
                </div>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
