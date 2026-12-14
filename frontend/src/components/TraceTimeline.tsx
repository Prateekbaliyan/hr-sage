import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { TraceStep } from "../api/client";
import { SPRING_SNAPPY, SPRING_SOFT } from "../styles/motion";

interface TraceTimelineProps {
  steps: TraceStep[];
  sufficiencyScore?: number | null;
  threshold?: number;
  liveStreaming?: boolean;
  onExportJson?: () => void;
}

type AgentNodeKey =
  | "Language Agent"
  | "Query Agent"
  | "Retrieval Agent"
  | "Verification Agent"
  | "Action / Response Agent";

const PIPELINE_NODES: Array<{ key: AgentNodeKey; short: string; x: number }> = [
  { key: "Language Agent", short: "Lang", x: 52 },
  { key: "Query Agent", short: "Query", x: 158 },
  { key: "Retrieval Agent", short: "Retrieval", x: 264 },
  { key: "Verification Agent", short: "Verify", x: 370 },
  { key: "Action / Response Agent", short: "Action", x: 476 },
];

/** Spring-physics Sufficiency Dial + interactive SVG Agent Pipeline Map with compact list toggle. */
export function TraceTimeline({
  steps,
  sufficiencyScore,
  threshold = 0.65,
  liveStreaming = false,
  onExportJson,
}: TraceTimelineProps) {
  const reduced = useReducedMotion();
  const [viewMode, setViewMode] = useState<"map" | "list">("map");
  const [selectedStepNumber, setSelectedStepNumber] = useState<number | null>(null);

  const score = typeof sufficiencyScore === "number" ? Math.max(0, Math.min(1, sufficiencyScore)) : null;
  const needleAngle = score !== null ? -90 + score * 180 : -90;
  const threshAngle = -90 + threshold * 180;
  const dialColor =
    score === null
      ? "var(--ink-muted)"
      : score >= threshold
      ? "var(--accent-primary)"
      : "var(--accent-terracotta)";

  const hasInvestigate = steps.some((s) => s.decision === "INVESTIGATE");
  const hasWebSearch = steps.some((s) => s.decision === "WEB_SEARCH" || s.agent_name === "Web Search Tool");
  const latestStep = steps[steps.length - 1];

  const selectedStep =
    steps.find((s) => s.step_number === selectedStepNumber) ?? latestStep ?? null;

  function stepForNode(nodeKey: AgentNodeKey): TraceStep | undefined {
    const matches = steps.filter((s) => s.agent_name === nodeKey);
    return matches[matches.length - 1];
  }

  return (
    <div
      style={{
        borderTop: "1px solid var(--border-hairline)",
        marginTop: "0.85rem",
        paddingTop: "0.75rem",
      }}
      aria-live="polite"
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.6rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
          <span className="font-mono" style={{ fontSize: "0.75rem", fontWeight: 600, letterSpacing: "0.06em" }}>
            EXECUTION TRACE ({steps.length} STEPS)
          </span>

          {/* Semicircular Sufficiency Dial with spring needle + threshold tick */}
          {score !== null && (
            <div style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
              <svg width="70" height="40" viewBox="0 0 100 58" aria-label={`Sufficiency ${Math.round(score * 100)}%`}>
                <path
                  d="M 10 50 A 40 40 0 0 1 90 50"
                  fill="none"
                  stroke="var(--border-hairline)"
                  strokeWidth="7"
                  strokeLinecap="round"
                />
                {/* Threshold tick mark */}
                <g transform={`translate(50, 50) rotate(${threshAngle})`}>
                  <line x1="0" y1="-34" x2="0" y2="-45" stroke="var(--ink-muted)" strokeWidth="2" />
                </g>
                {/* Animated Needle */}
                <motion.g
                  initial={false}
                  animate={{ rotate: needleAngle }}
                  transition={reduced ? { duration: 0.1 } : SPRING_SOFT}
                  style={{ transformBox: "view-box", transformOrigin: "50px 50px" }}
                >
                  <line
                    x1="50"
                    y1="50"
                    x2="50"
                    y2="14"
                    stroke={dialColor}
                    strokeWidth="2.6"
                    strokeLinecap="round"
                  />
                  <circle cx="50" cy="50" r="4" fill={dialColor} />
                </motion.g>
              </svg>
              <span className="font-mono" style={{ fontSize: "0.74rem", color: dialColor, fontWeight: 600 }}>
                suff {Math.round(score * 100)}% <span style={{ color: "var(--ink-muted)", fontWeight: 400 }}>(min {Math.round(threshold * 100)}%)</span>
              </span>
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: "0.35rem", alignItems: "center" }}>
          <button
            type="button"
            className="btn"
            style={{ padding: "0.2rem 0.5rem", fontSize: "0.72rem" }}
            onClick={() => setViewMode(viewMode === "map" ? "list" : "map")}
          >
            {viewMode === "map" ? "List View" : "Pipeline Map"}
          </button>
          {onExportJson && (
            <button
              type="button"
              className="btn"
              style={{ padding: "0.2rem 0.55rem", fontSize: "0.72rem" }}
              onClick={onExportJson}
            >
              Export JSON
            </button>
          )}
        </div>
      </div>

      {viewMode === "map" ? (
        <div style={{ marginTop: "0.65rem" }}>
          <div style={{ overflowX: "auto" }}>
            <svg
              viewBox="0 0 530 132"
              width="100%"
              style={{ minWidth: "380px", maxHeight: "140px", display: "block" }}
              role="img"
              aria-label="Agent pipeline execution map"
            >
              {/* Main horizontal track */}
              <line x1="52" y1="62" x2="476" y2="62" stroke="var(--border-hairline)" strokeWidth="2.5" />

              {/* Travelling dot when live streaming */}
              {liveStreaming && !reduced && (
                <motion.circle
                  r="4"
                  cy="62"
                  fill="var(--accent-mustard)"
                  animate={{ cx: [52, 476] }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
                />
              )}

              {/* Investigation loop-back arc (Verify -> Retrieval) */}
              {hasInvestigate && (
                <g>
                  <path
                    d="M 370 44 Q 317 8 264 44"
                    fill="none"
                    stroke="var(--accent-mustard)"
                    strokeWidth="2"
                    strokeDasharray="4 3"
                  />
                  <text
                    x="317"
                    y="17"
                    textAnchor="middle"
                    fill="var(--ink-muted)"
                    fontSize="9"
                    fontFamily="var(--font-mono)"
                  >
                    INVESTIGATE LOOP
                  </text>
                </g>
              )}

              {/* External Web Search branch */}
              {hasWebSearch && (
                <g>
                  <path
                    d="M 370 80 L 370 114 L 440 114"
                    fill="none"
                    stroke="var(--accent-slate)"
                    strokeWidth="2"
                  />
                  <rect
                    x="426"
                    y="102"
                    width="82"
                    height="22"
                    rx="3"
                    fill="var(--bg-surface)"
                    stroke="var(--accent-slate)"
                    strokeWidth="1.5"
                  />
                  <text
                    x="467"
                    y="116"
                    textAnchor="middle"
                    fill="var(--accent-slate)"
                    fontSize="9"
                    fontFamily="var(--font-mono)"
                    fontWeight="600"
                  >
                    EXTERNAL
                  </text>
                </g>
              )}

              {/* 4 Specialized Agent Nodes */}
              {PIPELINE_NODES.map((node) => {
                const match = stepForNode(node.key);
                const visited = Boolean(match);
                const isActive = liveStreaming && latestStep?.agent_name === node.key;
                const isSelected = selectedStep?.agent_name === node.key;
                const strokeColor =
                  match?.decision === "ESCALATE"
                    ? "var(--accent-terracotta)"
                    : visited
                    ? "var(--accent-primary)"
                    : "var(--border-hairline)";

                return (
                  <g
                    key={node.key}
                    style={{ cursor: visited ? "pointer" : "default" }}
                    onClick={() => match && setSelectedStepNumber(match.step_number)}
                  >
                    {isActive && !reduced && (
                      <motion.circle
                        cx={node.x}
                        cy="62"
                        r="24"
                        fill="none"
                        stroke="var(--accent-mustard)"
                        strokeWidth="2"
                        animate={{ scale: [0.9, 1.18, 0.9], opacity: [0.85, 0.2, 0.85] }}
                        transition={{ duration: 1.2, repeat: Infinity }}
                      />
                    )}
                    <circle
                      cx={node.x}
                      cy="62"
                      r="19"
                      fill={isSelected ? "var(--bg-inset)" : "var(--bg-surface)"}
                      stroke={strokeColor}
                      strokeWidth={isSelected ? "2.8" : "2"}
                    />
                    <text
                      x={node.x}
                      y="65"
                      textAnchor="middle"
                      fill="var(--ink-primary)"
                      fontSize="9.5"
                      fontFamily="var(--font-mono)"
                      fontWeight="600"
                    >
                      {node.short}
                    </text>
                    {match && (
                      <text
                        x={node.x}
                        y="94"
                        textAnchor="middle"
                        fill="var(--ink-muted)"
                        fontSize="8.5"
                        fontFamily="var(--font-mono)"
                      >
                        {match.duration_ms}ms
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {selectedStep && (
            <motion.div
              key={selectedStep.step_number}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SPRING_SNAPPY}
              style={{
                marginTop: "0.35rem",
                padding: "0.55rem 0.7rem",
                background: "var(--bg-inset)",
                borderLeft: "2px solid var(--accent-primary)",
                borderRadius: "var(--radius-sm)",
                fontSize: "0.82rem",
              }}
            >
              <div className="font-mono" style={{ fontSize: "0.73rem", fontWeight: 600 }}>
                Step #{selectedStep.step_number} [{selectedStep.workflow_step}] · {selectedStep.agent_name}
                {selectedStep.decision ? ` → ${selectedStep.decision}` : ""} ({selectedStep.duration_ms} ms)
              </div>
              <div style={{ marginTop: "0.2rem" }}>{selectedStep.summary}</div>
            </motion.div>
          )}
        </div>
      ) : (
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
      )}
    </div>
  );
}
