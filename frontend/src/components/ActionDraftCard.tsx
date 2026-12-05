import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ActionRequestRecord, apiFetch } from "../api/client";
import { showStampToast } from "../context/UiContext";
import { SPRING_SNAPPY } from "../styles/motion";
import { StampBadge } from "./StampBadge";

interface ActionDraftCardProps {
  draft: ActionRequestRecord;
  onUpdated: (updated: ActionRequestRecord) => void;
}

const HOLD_MS = 850;

/** Confirmation-gated HR Action Autopilot card with Hold-to-Sign signature stroke. */
export function ActionDraftCard({ draft, onUpdated }: ActionDraftCardProps) {
  const [payload, setPayload] = useState<Record<string, unknown>>(draft.payload_json);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [holdProgress, setHoldProgress] = useState(0);
  const holdTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);
  const reduced = useReducedMotion();

  const isDraft = draft.status === "draft";

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) cancelAnimationFrame(holdTimerRef.current);
    };
  }, []);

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
      showStampToast(
        "SUBMITTED",
        "verified",
        `Mock HRIS ref: ${confirmed.external_ref_id ?? draft.id}`
      );
      onUpdated(confirmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Confirmation failed");
    } finally {
      setBusy(false);
      setHoldProgress(0);
    }
  }

  function startHold() {
    if (!isDraft || busy) return;
    if (reduced) {
      handleConfirm();
      return;
    }
    holdStartRef.current = performance.now();
    const tick = (now: number) => {
      const pct = Math.min(1, (now - holdStartRef.current) / HOLD_MS);
      setHoldProgress(pct);
      if (pct >= 1) {
        holdTimerRef.current = null;
        handleConfirm();
        return;
      }
      holdTimerRef.current = requestAnimationFrame(tick);
    };
    holdTimerRef.current = requestAnimationFrame(tick);
  }

  function cancelHold() {
    if (holdTimerRef.current !== null) {
      cancelAnimationFrame(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldProgress(0);
  }

  async function handleCancel() {
    setBusy(true);
    setError(null);
    try {
      const cancelled = await apiFetch<ActionRequestRecord>(`/api/actions/${draft.id}/cancel`, {
        method: "POST",
      });
      showStampToast("CANCELLED", "superseded", `Draft #${draft.id} discarded`);
      onUpdated(cancelled);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancel failed");
    } finally {
      setBusy(false);
    }
  }

  const label = draft.action_type.replace(/_/g, " ").toUpperCase();

  return (
    <motion.div
      className="paper-panel"
      animate={
        draft.status === "cancelled" && !reduced
          ? { rotate: -0.7, opacity: 0.78 }
          : { rotate: 0, opacity: 1 }
      }
      transition={SPRING_SNAPPY}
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
            label={draft.status === "confirmed" ? "SUBMITTED" : draft.status.toUpperCase()}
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
        <div style={{ display: "flex", gap: "0.6rem", marginTop: "0.8rem", alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onPointerDown={startHold}
            onPointerUp={cancelHold}
            onPointerLeave={cancelHold}
            onKeyDown={(e) => {
              if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                e.preventDefault();
                startHold();
              }
            }}
            onKeyUp={(e) => {
              if (e.key === " " || e.key === "Enter") cancelHold();
            }}
            style={{ position: "relative", overflow: "hidden", minWidth: "210px", justifyContent: "center" }}
          >
            <span
              aria-hidden="true"
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                bottom: 0,
                width: `${holdProgress * 100}%`,
                background: "rgba(255,255,255,0.22)",
                pointerEvents: "none",
              }}
            />
            <svg
              width="24"
              height="14"
              viewBox="0 0 24 14"
              aria-hidden="true"
              style={{ position: "relative", zIndex: 1 }}
            >
              <path
                d="M2 11 Q6 3 9 10 T16 7 T22 9"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeDasharray="36"
                strokeDashoffset={36 * (1 - holdProgress)}
              />
            </svg>
            <span style={{ position: "relative", zIndex: 1 }}>
              {busy
                ? "Submitting..."
                : holdProgress > 0
                ? "Signing..."
                : "Hold to Sign & Submit"}
            </span>
          </button>

          <button type="button" className="btn btn-danger" disabled={busy} onClick={handleCancel}>
            Cancel Draft
          </button>
        </div>
      )}
    </motion.div>
  );
}
