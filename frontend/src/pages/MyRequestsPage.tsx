import { useEffect, useState } from "react";
import { ActionRequestRecord, apiFetch, TicketRecord } from "../api/client";
import { ActionDraftCard } from "../components/ActionDraftCard";
import { StampBadge } from "../components/StampBadge";

export function MyRequestsPage() {
  const [actions, setActions] = useState<ActionRequestRecord[]>([]);
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    try {
      const [acts, tks] = await Promise.all([
        apiFetch<ActionRequestRecord[]>("/api/actions/my"),
        apiFetch<TicketRecord[]>("/api/tickets/my"),
      ]);
      setActions(acts);
      setTickets(tks);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load requests");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function createQuickDraft(actionType: "leave_request" | "hr_ticket" | "onboarding_checklist") {
    const defaultPayloads: Record<string, Record<string, unknown>> = {
      leave_request: {
        leave_type: "annual",
        dates: "2026-04-20 to 2026-04-21",
        days: 2,
        reason: "Personal planned leave",
      },
      hr_ticket: {
        subject: "Policy clarification request",
        details: "Requesting HR confirmation on a policy detail.",
      },
      onboarding_checklist: {
        items: [
          { task: "Submit PAN, Aadhaar, bank cheque, and signed NDA", done: false },
          { task: "Collect laptop and activate SSO + MFA", done: false },
          { task: "Complete HR Orientation & POSH/InfoSec training", done: false },
          { task: "Manager 30-60-90 day expectation 1:1", done: false },
        ],
      },
    };
    try {
      await apiFetch<ActionRequestRecord>("/api/actions/draft", {
        method: "POST",
        body: JSON.stringify({ action_type: actionType, payload: defaultPayloads[actionType] }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to prepare draft");
    }
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem" }}>My Requests &amp; Escalations</h1>
          <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
            Review prepared drafts (confirmation required before mock HRIS submission) and track HR ticket replies.
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={() => createQuickDraft("leave_request")}>
            + Leave Draft
          </button>
          <button type="button" className="btn" onClick={() => createQuickDraft("hr_ticket")}>
            + HR Ticket Draft
          </button>
          <button type="button" className="btn" onClick={() => createQuickDraft("onboarding_checklist")}>
            + Onboarding Checklist
          </button>
        </div>
      </div>

      <hr className="ledger-rule" />

      {loading && <p style={{ color: "var(--ink-muted)" }}>Loading your records...</p>}
      {error && <p style={{ color: "var(--accent-terracotta)" }}>{error}</p>}

      <section style={{ marginBottom: "1.75rem" }}>
        <h2 style={{ fontSize: "1.2rem", marginBottom: "0.6rem" }}>
          HR Action Drafts &amp; Submissions ({actions.length})
        </h2>
        {actions.length === 0 ? (
          <p style={{ color: "var(--ink-muted)" }}>No prepared actions yet.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
            {actions.map((act) => (
              <ActionDraftCard
                key={act.id}
                draft={act}
                onUpdated={(updated) =>
                  setActions((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
                }
              />
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 style={{ fontSize: "1.2rem", marginBottom: "0.6rem" }}>
          Escalated HR Tickets ({tickets.length})
        </h2>
        {tickets.length === 0 ? (
          <p style={{ color: "var(--ink-muted)" }}>No escalated questions yet.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {tickets.map((t) => (
              <article key={t.id} className="paper-panel">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
                  <strong>
                    Ticket #{t.id}: {t.subject}
                  </strong>
                  <StampBadge
                    label={t.status.toUpperCase()}
                    variant={t.status === "answered" ? "verified" : "escalated"}
                  />
                </div>
                <p style={{ marginTop: "0.5rem", marginBottom: "0.4rem", whiteSpace: "pre-wrap" }}>
                  {t.question}
                </p>
                {t.hr_reply ? (
                  <div
                    style={{
                      marginTop: "0.5rem",
                      padding: "0.65rem 0.8rem",
                      background: "var(--bg-inset)",
                      borderLeft: "3px solid var(--accent-primary)",
                    }}
                  >
                    <div className="font-mono" style={{ fontSize: "0.73rem", color: "var(--accent-primary)", fontWeight: 600 }}>
                      HR REPLY
                    </div>
                    <div style={{ marginTop: "0.2rem" }}>{t.hr_reply}</div>
                  </div>
                ) : (
                  <div className="font-mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                    Awaiting HR review
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
