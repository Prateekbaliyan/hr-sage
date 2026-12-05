import { useState } from "react";
import { ActionRequestRecord, apiFetch } from "../api/client";
import { StampBadge } from "./StampBadge";

interface ActionDraftCardProps {
  draft: ActionRequestRecord;
  onUpdated: (updated: ActionRequestRecord) => void;
}

/** Confirmation-gated HR Action Autopilot card for leave requests, tickets, and checklists. */
export function ActionDraftCard({ draft, onUpdated }: ActionDraftCardProps) {
  const [payload, setPayload] = useState<Record<string, unknown>>(draft.payload_json);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDraft = draft.status === "draft";

  async function handleConfirm() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch<ActionRequestRecord>(`/api/actions/${draft.id}`, {
        method: "PATCH",
        body: JSON.stringify({ payload }),
      });
      const confirmed = await apiFetch<ActionRequestRecord>(`/api/actions/${draft.id}/confirm`, {
        method: "POST",
      });
      onUpdated(confirmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Confirmation failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    setBusy(true);
    setError(null);
    try {
      const cancelled = await apiFetch<ActionRequestRecord>(`/api/actions/${draft.id}/cancel`, {
        method: "POST",
      });
      onUpdated(cancelled);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancel failed");
    } finally {
      setBusy(false);
    }
  }

  const label = draft.action_type.replace(/_/g, " ").toUpperCase();

  return (
    <div
      className="paper-panel"
      style={{
        marginTop: "0.75rem",
        background: "var(--bg-inset)",
        borderLeft: "3px solid var(--accent-primary)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
        <div className="font-mono" style={{ fontSize: "0.78rem", fontWeight: 600 }}>
          HR ACTION · {label} (#{draft.id})
        </div>
        <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
          {draft.external_ref_id && (
            <span className="font-mono" style={{ fontSize: "0.76rem", color: "var(--accent-primary)", fontWeight: 600 }}>
              REF: {draft.external_ref_id}
            </span>
          )}
          <StampBadge
            label={draft.status === "confirmed" ? "CONFIRMED · SUBMITTED" : draft.status.toUpperCase()}
            variant={
              draft.status === "confirmed"
                ? "verified"
                : draft.status === "cancelled"
                ? "superseded"
                : "clarify"
            }
          />
        </div>
      </div>

      <div style={{ marginTop: "0.65rem", display: "grid", gap: "0.5rem", fontSize: "0.86rem" }}>
        {draft.action_type === "leave_request" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
              <label>
                <span className="font-mono" style={{ fontSize: "0.74rem" }}>Leave Type</span>
                <select
                  className="input-field"
                  disabled={!isDraft}
                  value={String(payload.leave_type ?? "annual")}
                  onChange={(e) => setPayload({ ...payload, leave_type: e.target.value })}
                >
                  <option value="annual">Annual Leave</option>
                  <option value="sick">Sick Leave</option>
                  <option value="casual">Casual Leave</option>
                </select>
              </label>
              <label>
                <span className="font-mono" style={{ fontSize: "0.74rem" }}>Dates</span>
                <input
                  type="text"
                  className="input-field"
                  disabled={!isDraft}
                  value={String(payload.dates ?? "")}
                  onChange={(e) => setPayload({ ...payload, dates: e.target.value })}
                />
              </label>
            </div>
            <label>
              <span className="font-mono" style={{ fontSize: "0.74rem" }}>Reason</span>
              <input
                type="text"
                className="input-field"
                disabled={!isDraft}
                value={String(payload.reason ?? "")}
                onChange={(e) => setPayload({ ...payload, reason: e.target.value })}
              />
            </label>
          </>
        )}

        {draft.action_type === "hr_ticket" && (
          <>
            <label>
              <span className="font-mono" style={{ fontSize: "0.74rem" }}>Subject</span>
              <input
                type="text"
                className="input-field"
                disabled={!isDraft}
                value={String(payload.subject ?? "")}
                onChange={(e) => setPayload({ ...payload, subject: e.target.value })}
              />
            </label>
            <label>
              <span className="font-mono" style={{ fontSize: "0.74rem" }}>Details</span>
              <textarea
                rows={2}
                className="input-field"
                disabled={!isDraft}
                value={String(payload.details ?? "")}
                onChange={(e) => setPayload({ ...payload, details: e.target.value })}
              />
            </label>
          </>
        )}

        {draft.action_type === "onboarding_checklist" && (
          <ul style={{ margin: "0.25rem 0", paddingLeft: "1.2rem" }}>
            {Array.isArray(payload.items) &&
              payload.items.map((item: { task?: string; done?: boolean }, idx: number) => (
                <li key={idx}>{item.task}</li>
              ))}
          </ul>
        )}
      </div>

      {error && <p style={{ color: "var(--accent-terracotta)", fontSize: "0.82rem", marginBottom: 0 }}>{error}</p>}

      {isDraft && (
        <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.75rem" }}>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={handleConfirm}>
            {busy ? "Submitting..." : "Confirm & Submit (Mock HRIS)"}
          </button>
          <button type="button" className="btn btn-danger" disabled={busy} onClick={handleCancel}>
            Cancel Draft
          </button>
        </div>
      )}
    </div>
  );
}
