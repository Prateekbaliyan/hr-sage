import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { apiFetch, PolicyDiffResponse } from "../api/client";
import { SPRING_SNAPPY } from "../styles/motion";
import { PaperSkeleton } from "./PaperSkeleton";
import { StampBadge } from "./StampBadge";

interface DiffViewerModalProps {
  versionId: number;
  onClose: () => void;
}

type ChangeFilter = "all" | "added" | "modified" | "removed" | "unchanged";

/** Two-pane synchronized redline diff with change filter chips, mini-map, and margin summary. */
export function DiffViewerModal({ versionId, onClose }: DiffViewerModalProps) {
  const [diff, setDiff] = useState<PolicyDiffResponse | null>(null);
  const [filter, setFilter] = useState<ChangeFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reduced = useReducedMotion();

  const scrollPaneRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Record<number, HTMLDivElement | null>>({});

  function loadDiff() {
    setLoading(true);
    setError(null);
    apiFetch<PolicyDiffResponse>(`/api/documents/versions/${versionId}/diff`)
      .then(setDiff)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to compute diff"))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadDiff();
  }, [versionId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const visibleSections = (diff?.sections ?? []).filter(
    (s) => filter === "all" || s.change_type === filter
  );

  function jumpToSection(idx: number) {
    sectionRefs.current[idx]?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div
      className="cmdk-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Policy Change Intelligence Diff"
      style={{ padding: "1rem", alignItems: "center" }}
      onClick={onClose}
    >
      <motion.div
        className="paper-panel"
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={SPRING_SNAPPY}
        style={{
          maxWidth: "1020px",
          width: "100%",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          padding: "1.3rem",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
          <div>
            <h2 style={{ fontSize: "1.35rem" }}>Policy Change Intelligence</h2>
            {diff && (
              <div className="font-mono" style={{ fontSize: "0.76rem", color: "var(--ink-muted)" }}>
                {diff.document_title} · {diff.previous_version_label ?? "Initial"} → {diff.new_version_label}
              </div>
            )}
          </div>
          <button type="button" className="btn" onClick={onClose}>
            <X size={14} />
            <span>Close</span>
          </button>
        </div>

        {loading && <div style={{ marginTop: "1rem" }}><PaperSkeleton lines={5} /></div>}
        {error && (
          <div role="alert" className="paper-panel" style={{ marginTop: "0.85rem", borderLeft: "3px solid var(--accent-terracotta)" }}>
            <p style={{ color: "var(--accent-terracotta)", margin: 0 }}>{error}</p>
            <button type="button" className="btn" style={{ marginTop: "0.5rem" }} onClick={loadDiff}>
              Retry
            </button>
          </div>
        )}

        {diff && (
          <>
            {/* Margin-note summary card */}
            <div
              style={{
                marginTop: "0.8rem",
                padding: "0.75rem 0.9rem",
                background: "var(--bg-inset)",
                border: "1px solid var(--border-hairline)",
                borderLeft: "3px solid var(--accent-mustard)",
                borderRadius: "var(--radius-sm)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.65rem",
              }}
            >
              <div>
                <span className="handwritten-note">editor summary</span>
                <div style={{ fontWeight: 600, fontSize: "0.9rem" }}>{diff.plain_summary}</div>
              </div>

              {/* Filter chips */}
              <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
                {(
                  [
                    ["all", `All (${diff.sections.length})`],
                    ["added", `+ Added (${diff.counts.added})`],
                    ["modified", `~ Modified (${diff.counts.modified})`],
                    ["removed", `- Removed (${diff.counts.removed})`],
                    ["unchanged", `Unchanged (${diff.counts.unchanged})`],
                  ] as Array<[ChangeFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`btn${filter === key ? " btn-primary" : ""}`}
                    style={{ padding: "0.22rem 0.55rem", fontSize: "0.74rem" }}
                    onClick={() => setFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {diff.flagged_conflicts.length > 0 && (
              <div
                role="alert"
                style={{
                  marginTop: "0.75rem",
                  padding: "0.7rem 0.9rem",
                  border: "1.5px solid var(--accent-terracotta)",
                  borderRadius: "var(--radius-sm)",
                  color: "var(--accent-terracotta)",
                }}
              >
                <strong>Cross-Document Policy Conflict Flagged:</strong>
                {diff.flagged_conflicts.map((c, idx) => (
                  <div key={idx} style={{ marginTop: "0.25rem", fontSize: "0.86rem" }}>
                    • <strong>{c.topic}:</strong> {c.detail}
                  </div>
                ))}
              </div>
            )}

            {/* Synchronized Two-Pane Redline Container + Mini-Map */}
            <div style={{ position: "relative", flex: 1, minHeight: 0, marginTop: "0.85rem", display: "flex", gap: "0.5rem" }}>
              <div
                ref={scrollPaneRef}
                style={{
                  flex: 1,
                  overflowY: "auto",
                  maxHeight: "52vh",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.8rem",
                  paddingRight: "0.35rem",
                }}
              >
                {visibleSections.length === 0 ? (
                  <p style={{ color: "var(--ink-muted)" }}>No sections match the selected filter.</p>
                ) : (
                  visibleSections.map((sec, idx) => (
                    <motion.div
                      key={`${sec.section_heading}-${idx}`}
                      ref={(el) => {
                        sectionRefs.current[idx] = el;
                      }}
                      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.22, delay: Math.min(idx * 0.04, 0.2) }}
                      style={{
                        border: "1px solid var(--border-hairline)",
                        borderRadius: "var(--radius-sm)",
                        padding: "0.8rem",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "0.94rem" }}>{sec.section_heading}</strong>
                        <StampBadge
                          label={sec.change_type.toUpperCase()}
                          variant={
                            sec.change_type === "added"
                              ? "verified"
                              : sec.change_type === "removed"
                              ? "escalated"
                              : sec.change_type === "modified"
                              ? "clarify"
                              : "superseded"
                          }
                          slam={false}
                        />
                      </div>

                      <div
                        style={{
                          marginTop: "0.55rem",
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
                          gap: "0.75rem",
                          fontSize: "0.85rem",
                        }}
                      >
                        <div
                          style={{
                            background: "var(--bg-paper)",
                            padding: "0.65rem",
                            borderRadius: "var(--radius-sm)",
                            borderLeft:
                              sec.change_type === "modified" || sec.change_type === "removed"
                                ? "3px solid var(--accent-terracotta)"
                                : "2px solid var(--border-hairline)",
                          }}
                        >
                          <div className="font-mono" style={{ fontSize: "0.7rem", color: "var(--ink-muted)", marginBottom: "0.25rem" }}>
                            PREVIOUS ({diff.previous_version_label ?? "none"})
                          </div>
                          <div
                            style={{
                              textDecoration:
                                sec.change_type === "removed" || sec.change_type === "modified"
                                  ? "line-through"
                                  : "none",
                              color:
                                sec.change_type === "removed" || sec.change_type === "modified"
                                  ? "var(--accent-terracotta)"
                                  : "var(--ink-primary)",
                            }}
                          >
                            {sec.old_text || "(Not present in previous version)"}
                          </div>
                        </div>

                        <div
                          style={{
                            background: "var(--bg-paper)",
                            padding: "0.65rem",
                            borderRadius: "var(--radius-sm)",
                            borderLeft:
                              sec.change_type === "modified" || sec.change_type === "added"
                                ? "3px solid var(--accent-primary)"
                                : "2px solid var(--border-hairline)",
                          }}
                        >
                          <div className="font-mono" style={{ fontSize: "0.7rem", color: "var(--ink-muted)", marginBottom: "0.25rem" }}>
                            NEW ({diff.new_version_label})
                          </div>
                          <div
                            style={{
                              textDecoration:
                                sec.change_type === "added" || sec.change_type === "modified"
                                  ? "underline"
                                  : "none",
                              textDecorationColor: "var(--accent-primary)",
                              textUnderlineOffset: "3px",
                              color:
                                sec.change_type === "added" || sec.change_type === "modified"
                                  ? "var(--accent-primary)"
                                  : "var(--ink-primary)",
                            }}
                          >
                            {sec.new_text || "(Removed in this version)"}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  ))
                )}
              </div>

              {/* Scrollbar Change Mini-Map */}
              <div
                aria-label="Diff change mini-map"
                style={{
                  width: "14px",
                  background: "var(--bg-inset)",
                  border: "1px solid var(--border-hairline)",
                  borderRadius: "3px",
                  display: "flex",
                  flexDirection: "column",
                  padding: "2px",
                  gap: "3px",
                }}
              >
                {visibleSections.map((sec, idx) => {
                  const color =
                    sec.change_type === "added"
                      ? "var(--accent-primary)"
                      : sec.change_type === "removed"
                      ? "var(--accent-terracotta)"
                      : sec.change_type === "modified"
                      ? "var(--accent-mustard)"
                      : "var(--border-hairline)";
                  return (
                    <button
                      key={idx}
                      type="button"
                      title={`${sec.section_heading} (${sec.change_type})`}
                      onClick={() => jumpToSection(idx)}
                      style={{
                        flex: 1,
                        border: "none",
                        padding: 0,
                        cursor: "pointer",
                        borderRadius: "1px",
                        background: color,
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
}
