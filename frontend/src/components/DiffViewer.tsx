import { useEffect, useState } from "react";
import { apiFetch, PolicyDiffResponse } from "../api/client";
import { StampBadge } from "./StampBadge";

interface DiffViewerModalProps {
  versionId: number;
  onClose: () => void;
}

/** Policy Change Intelligence modal: classic paper redline side-by-side diff + conflict flags. */
export function DiffViewerModal({ versionId, onClose }: DiffViewerModalProps) {
  const [diff, setDiff] = useState<PolicyDiffResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<PolicyDiffResponse>(`/api/documents/versions/${versionId}/diff`)
      .then(setDiff)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to compute diff"))
      .finally(() => setLoading(false));
  }, [versionId]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Policy Change Intelligence Diff"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(24, 26, 28, 0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem",
        zIndex: 1000,
      }}
    >
      <div
        className="paper-panel"
        style={{ maxWidth: "960px", width: "100%", maxHeight: "88vh", overflowY: "auto", padding: "1.4rem" }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
          <div>
            <h2 style={{ fontSize: "1.35rem" }}>Policy Change Intelligence</h2>
            {diff && (
              <div className="font-mono" style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                {diff.document_title} · {diff.previous_version_label ?? "Initial"} → {diff.new_version_label}
              </div>
            )}
          </div>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>

        {loading && <p style={{ color: "var(--ink-muted)" }}>Comparing policy sections...</p>}
        {error && <p style={{ color: "var(--accent-terracotta)" }}>{error}</p>}

        {diff && (
          <>
            <div
              style={{
                marginTop: "0.9rem",
                padding: "0.75rem 0.9rem",
                background: "var(--bg-inset)",
                border: "1px solid var(--border-hairline)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <div style={{ fontWeight: 600, fontSize: "0.92rem" }}>{diff.plain_summary}</div>
              <div className="font-mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)", marginTop: "0.3rem" }}>
                +{diff.counts.added} added · ~{diff.counts.modified} modified · -{diff.counts.removed} removed · {diff.counts.unchanged} unchanged
              </div>
            </div>

            {diff.flagged_conflicts.length > 0 && (
              <div
                role="alert"
                style={{
                  marginTop: "0.85rem",
                  padding: "0.75rem 0.9rem",
                  border: "1.5px solid var(--accent-terracotta)",
                  borderRadius: "var(--radius-sm)",
                  color: "var(--accent-terracotta)",
                }}
              >
                <strong>Cross-Document Policy Conflict Flagged:</strong>
                {diff.flagged_conflicts.map((c, idx) => (
                  <div key={idx} style={{ marginTop: "0.3rem", fontSize: "0.88rem" }}>
                    • <strong>{c.topic}:</strong> {c.detail}
                  </div>
                ))}
              </div>
            )}

            <div style={{ marginTop: "1rem", display: "flex", flexDirection: "column", gap: "0.85rem" }}>
              {diff.sections.map((sec, idx) => (
                <div
                  key={idx}
                  style={{
                    border: "1px solid var(--border-hairline)",
                    borderRadius: "var(--radius-sm)",
                    padding: "0.85rem",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                    <strong style={{ fontSize: "0.95rem" }}>{sec.section_heading}</strong>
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
                    />
                  </div>

                  <div
                    style={{
                      marginTop: "0.6rem",
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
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
                      <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)", marginBottom: "0.3rem" }}>
                        PREVIOUS ({diff.previous_version_label ?? "none"})
                      </div>
                      <div
                        style={{
                          textDecoration: sec.change_type === "removed" ? "line-through" : "none",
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
                      <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)", marginBottom: "0.3rem" }}>
                        NEW ({diff.new_version_label})
                      </div>
                      <div
                        style={{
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
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
