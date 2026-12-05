import { TraceStep } from "../api/client";

interface TraceTimelineProps {
  steps: TraceStep[];
  sufficiencyScore?: number | null;
  onExportJson?: () => void;
}

/** Semicircular sufficiency dial + vertical case-file execution trace timeline (Section 10 & 13). */
export function TraceTimeline({ steps, sufficiencyScore, onExportJson }: TraceTimelineProps) {
  const score = typeof sufficiencyScore === "number" ? Math.max(0, Math.min(1, sufficiencyScore)) : null;
  const arcLength = 125.6; // pi * r (r=40)
  const dashOffset = score !== null ? arcLength * (1 - score) : arcLength;
  const dialColor =
    score === null
      ? "var(--ink-muted)"
      : score >= 0.65
      ? "var(--accent-primary)"
      : "var(--accent-terracotta)";

  return (
    <div
      style={{
        borderTop: "1px solid var(--border-hairline)",
        marginTop: "0.85rem",
        paddingTop: "0.75rem",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.6rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <span className="font-mono" style={{ fontSize: "0.76rem", fontWeight: 600, letterSpacing: "0.06em" }}>
            EXECUTION TRACE ({steps.length} STEPS)
          </span>
          {score !== null && (
            <div style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
              <svg width="56" height="32" viewBox="0 0 100 55" aria-label={`Sufficiency ${Math.round(score * 100)}%`}>
                <path
                  d="M 10 50 A 40 40 0 0 1 90 50"
                  fill="none"
                  stroke="var(--border-hairline)"
                  strokeWidth="9"
                  strokeLinecap="round"
                />
                <path
                  d="M 10 50 A 40 40 0 0 1 90 50"
                  fill="none"
                  stroke={dialColor}
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={arcLength}
                  strokeDashoffset={dashOffset}
                  style={{ transition: "stroke-dashoffset 450ms ease" }}
                />
              </svg>
              <span className="font-mono" style={{ fontSize: "0.76rem", color: dialColor, fontWeight: 600 }}>
                suff {(score * 100).toFixed(0)}%
              </span>
            </div>
          )}
        </div>

        {onExportJson && (
          <button
            type="button"
            className="btn"
            style={{ padding: "0.2rem 0.55rem", fontSize: "0.74rem" }}
            onClick={onExportJson}
          >
            Export Trace JSON
          </button>
        )}
      </div>

      <ol
        style={{
          listStyle: "none",
          margin: "0.65rem 0 0",
          padding: "0 0 0 0.85rem",
          borderLeft: "1.5px solid var(--border-hairline)",
          display: "flex",
          flexDirection: "column",
          gap: "0.55rem",
        }}
      >
        {steps.map((s) => (
          <li key={s.step_number} style={{ position: "relative" }}>
            <span
              aria-hidden="true"
              style={{
                position: "absolute",
                left: "-1.15rem",
                top: "0.32rem",
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: s.decision === "ESCALATE" ? "var(--accent-terracotta)" : "var(--accent-primary)",
              }}
            />
            <div className="font-mono" style={{ fontSize: "0.75rem", display: "flex", flexWrap: "wrap", gap: "0.45rem", alignItems: "baseline" }}>
              <span style={{ fontWeight: 600 }}>
                #{s.step_number} [{s.workflow_step}] {s.agent_name}
              </span>
              {s.decision && (
                <span style={{ color: s.decision === "ESCALATE" ? "var(--accent-terracotta)" : "var(--accent-primary)", fontWeight: 600 }}>
                  → {s.decision}
                </span>
              )}
              <span style={{ color: "var(--ink-muted)" }}>{s.duration_ms} ms</span>
            </div>
            <div style={{ fontSize: "0.84rem", color: "var(--ink-primary)", marginTop: "0.1rem" }}>
              {s.summary}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
