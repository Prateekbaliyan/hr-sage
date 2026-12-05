import { useEffect, useState } from "react";
import { apiFetch, InboxTicketRecord } from "../api/client";
import { StampBadge } from "../components/StampBadge";
import { TraceTimeline } from "../components/TraceTimeline";

export function EscalationInboxPage() {
  const [tickets, setTickets] = useState<InboxTicketRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState("");
  const [flagGapOnReply, setFlagGapOnReply] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadInbox(keepSelected?: number) {
    try {
      const list = await apiFetch<InboxTicketRecord[]>("/api/tickets/inbox");
      setTickets(list);
      const nextId = keepSelected ?? selectedId ?? list[0]?.id ?? null;
      setSelectedId(nextId);
      const found = list.find((t) => t.id === nextId);
      setReplyText(found?.hr_reply ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load HR inbox");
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
      await loadInbox(selected.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reply failed");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleFlagGap() {
    if (!selected) return;
    try {
      await apiFetch(`/api/tickets/${selected.id}/flag-gap`, { method: "POST" });
      await loadInbox(selected.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Flag failed");
    }
  }

  return (
    <div>
      <h1 style={{ fontSize: "1.75rem" }}>HR Escalation Inbox</h1>
      <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
        Review employee inquiries that were escalated automatically or manually, inspect retrieved
        evidence and trace, reply, and flag policy gaps.
      </p>

      <hr className="ledger-rule" />
      {error && <p style={{ color: "var(--accent-terracotta)" }}>{error}</p>}

      <div className="inbox-grid">
        {/* Ticket list */}
        <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
          {tickets.length === 0 && (
            <p style={{ color: "var(--ink-muted)" }}>No escalated tickets in queue.</p>
          )}
          {tickets.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSelectedId(t.id);
                setReplyText(t.hr_reply ?? "");
              }}
              className="paper-panel"
              style={{
                textAlign: "left",
                cursor: "pointer",
                borderLeft:
                  t.id === selectedId
                    ? "3px solid var(--accent-primary)"
                    : "1px solid var(--border-hairline)",
                background: t.id === selectedId ? "var(--bg-inset)" : "var(--bg-surface)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: "0.4rem", alignItems: "center" }}>
                <span className="font-mono" style={{ fontSize: "0.74rem", fontWeight: 600 }}>
                  #{t.id} · {t.requester_name}
                </span>
                <StampBadge
                  label={t.status.toUpperCase()}
                  variant={t.status === "answered" ? "verified" : "escalated"}
                />
              </div>
              <div style={{ fontSize: "0.88rem", fontWeight: 500, marginTop: "0.3rem" }}>
                {t.subject}
              </div>
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)", marginTop: "0.2rem" }}>
                {t.requester_employment_type} · {t.requester_location}
                {t.flagged_policy_gap ? " · POLICY GAP" : ""}
              </div>
            </button>
          ))}
        </div>

        {/* Selected ticket inspector */}
        {selected ? (
          <div className="paper-panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
              <div>
                <h2 style={{ fontSize: "1.25rem" }}>Ticket #{selected.id}</h2>
                <div className="font-mono" style={{ fontSize: "0.76rem", color: "var(--ink-muted)" }}>
                  From {selected.requester_name} ({selected.requester_employment_type}, {selected.requester_location})
                </div>
              </div>
              <button type="button" className="btn" onClick={handleToggleFlagGap}>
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
                <div className="font-mono" style={{ fontSize: "0.75rem", fontWeight: 600 }}>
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
                  Also flag as Policy Gap for FAQ Insights
                </label>
                <button type="button" className="btn btn-primary" disabled={saving || !replyText.trim()} onClick={handleReply}>
                  {saving ? "Sending..." : "Send HR Reply"}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="paper-panel">
            <p style={{ color: "var(--ink-muted)", margin: 0 }}>Select a ticket to inspect evidence and reply.</p>
          </div>
        )}
      </div>
    </div>
  );
}
