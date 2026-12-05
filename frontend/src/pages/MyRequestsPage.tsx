import { useEffect, useState } from "react";
import { ClipboardList, MessageSquare, Plus, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ActionRequestRecord, apiFetch, TicketRecord } from "../api/client";
import { ActionDraftCard } from "../components/ActionDraftCard";
import { InkButton } from "../components/InkButton";
import { PaperSkeleton } from "../components/PaperSkeleton";
import { StampBadge } from "../components/StampBadge";

export function MyRequestsPage() {
  const [actions, setActions] = useState<ActionRequestRecord[]>([]);
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [acts, tks] = await Promise.all([
        apiFetch<ActionRequestRecord[]>("/api/actions/my"),
        apiFetch<TicketRecord[]>("/api/tickets/my"),
      ]);
      setActions(acts);
      setTickets(tks);
    } catch {
      setError("Could not load your requests and tickets right now.");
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
      toast.success("Prepared action draft — review and hold to sign when ready.");
      await loadAll();
    } catch {
      setError("Unable to create a quick draft right now.");
      toast.error("Failed to prepare draft");
    }
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <ClipboardList size={21} aria-hidden="true" style={{ color: "var(--accent-primary)" }} />
            <span>My Requests &amp; Escalations</span>
          </h1>
          <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
            Review prepared drafts (hold to sign before mock HRIS submission) and track HR ticket replies.
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={() => createQuickDraft("leave_request")}>
            <Plus size={14} aria-hidden="true" />
            <span>Leave Draft</span>
          </button>
          <button type="button" className="btn" onClick={() => createQuickDraft("hr_ticket")}>
            <Plus size={14} aria-hidden="true" />
            <span>HR Ticket Draft</span>
          </button>
          <button type="button" className="btn" onClick={() => createQuickDraft("onboarding_checklist")}>
            <Plus size={14} aria-hidden="true" />
            <span>Onboarding Checklist</span>
          </button>
        </div>
      </div>

      <hr className="ledger-rule" />

      {error && (
        <div
          className="paper-panel"
          role="alert"
          style={{
            borderColor: "var(--accent-terracotta)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "0.75rem",
            marginBottom: "1rem",
          }}
        >
          <span style={{ color: "var(--accent-terracotta)" }}>{error}</span>
          <InkButton type="button" onClick={loadAll}>
            <RefreshCw size={14} aria-hidden="true" />
            Retry
          </InkButton>
        </div>
      )}

      {loading ? (
        <PaperSkeleton lines={6} />
      ) : (
        <>
          <section style={{ marginBottom: "1.75rem" }}>
            <h2 style={{ fontSize: "1.2rem", marginBottom: "0.6rem" }}>
              HR Action Drafts &amp; Submissions ({actions.length})
            </h2>
            {actions.length === 0 ? (
              <div className="paper-panel" style={{ padding: "1.25rem", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
                <p style={{ color: "var(--ink-muted)", margin: 0 }}>
                  No action drafts on your desk yet. Draft a leave request in Chat Desk or start one quickly here.
                </p>
                <div style={{ display: "flex", gap: "0.45rem" }}>
                  <button type="button" className="btn btn-primary" onClick={() => createQuickDraft("leave_request")}>
                    Prepare Leave Draft
                  </button>
                  <Link to="/desk" className="btn" style={{ textDecoration: "none" }}>
                    Open Chat Desk
                  </Link>
                </div>
              </div>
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
              <div className="paper-panel" style={{ padding: "1.25rem", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
                <p style={{ color: "var(--ink-muted)", margin: 0 }}>
                  Nothing has been escalated to HR yet. Unresolved or ambiguous questions in Chat Desk can be escalated with one click.
                </p>
                <Link to="/desk" className="btn" style={{ textDecoration: "none" }}>
                  <MessageSquare size={14} aria-hidden="true" />
                  <span>Ask in Chat Desk</span>
                </Link>
              </div>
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
        </>
      )}
    </div>
  );
}
