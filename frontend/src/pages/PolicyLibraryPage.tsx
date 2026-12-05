import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Download, Eye, GitCompare, Layers } from "lucide-react";
import { apiFetch, fetchDocumentFile, PolicyDocument } from "../api/client";
import { DiffViewerModal } from "../components/DiffViewer";
import { PaperSkeleton } from "../components/PaperSkeleton";
import { StampBadge } from "../components/StampBadge";
import { SPRING_SNAPPY, SPRING_SOFT } from "../styles/motion";

/** Document Shelf: stacked policy sheaves that fan on hover and expand into a version timeline. */
export function PolicyLibraryPage() {
  const [docs, setDocs] = useState<PolicyDocument[]>([]);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [diffVersionId, setDiffVersionId] = useState<number | null>(null);
  const reduced = useReducedMotion();

  function loadPolicies() {
    setLoading(true);
    setError(null);
    apiFetch<PolicyDocument[]>("/api/documents")
      .then((list) => {
        setDocs(list);
        if (list.length > 0 && expandedId === null) setExpandedId(list[0].id);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load policies"))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadPolicies();
  }, []);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.5rem" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem" }}>Policy Library Shelf</h1>
          <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
            Click any policy sheaf to expand its version timeline, download originals, or compare revisions.
          </p>
        </div>
        <span className="font-mono" style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
          {docs.length} accessible policy files
        </span>
      </div>

      <hr className="ledger-rule" />

      {loading && <PaperSkeleton lines={5} />}
      {error && (
        <div role="alert" className="paper-panel" style={{ borderLeft: "3px solid var(--accent-terracotta)" }}>
          <p style={{ color: "var(--accent-terracotta)", margin: 0 }}>{error}</p>
          <button type="button" className="btn" style={{ marginTop: "0.55rem" }} onClick={loadPolicies}>
            Retry
          </button>
        </div>
      )}

      {!loading && !error && docs.length === 0 && (
        <div className="paper-panel">
          <p style={{ margin: 0, color: "var(--ink-muted)" }}>
            No policy documents are visible for your account tier yet.
          </p>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: "1.1rem", alignItems: "start" }}>
        {docs.map((doc) => {
          const isOpen = expandedId === doc.id;
          const activeVer = doc.versions.find((v) => v.status === "active") ?? doc.versions[0];
          return (
            <motion.article
              key={doc.id}
              layout={!reduced}
              transition={SPRING_SOFT}
              whileHover={reduced || isOpen ? undefined : { y: -3 }}
              className="paper-panel policy-shelf-card"
              style={{
                gridColumn: isOpen ? "1 / -1" : undefined,
                borderLeft: isOpen ? "3px solid var(--accent-primary)" : "1px solid var(--border-hairline)",
                position: "relative",
              }}
            >
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? null : doc.id)}
                style={{
                  width: "100%",
                  textAlign: "left",
                  background: "transparent",
                  border: "none",
                  padding: 0,
                  cursor: "pointer",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: "0.75rem",
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                    <Layers size={15} style={{ color: "var(--accent-primary)" }} />
                    <h2 style={{ fontSize: "1.12rem" }}>{doc.title}</h2>
                  </div>
                  <div className="font-mono" style={{ fontSize: "0.74rem", color: "var(--ink-muted)", marginTop: "0.25rem" }}>
                    {doc.domain.replace(/_/g, " ")} · access: {doc.access_level} · {doc.versions.length} version(s)
                  </div>
                </div>
                {activeVer && (
                  <StampBadge label={activeVer.version_label.toUpperCase()} variant="verified" slam={false} />
                )}
              </button>

              {isOpen && (
                <motion.div
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={SPRING_SNAPPY}
                  style={{
                    marginTop: "0.9rem",
                    paddingLeft: "0.95rem",
                    borderLeft: "2px solid var(--border-hairline)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.65rem",
                  }}
                >
                  {doc.versions.map((v) => (
                    <div
                      key={v.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: "0.55rem",
                        padding: "0.55rem 0.7rem",
                        background: "var(--bg-paper)",
                        border: "1px solid var(--border-hairline)",
                        borderRadius: "var(--radius-sm)",
                      }}
                    >
                      <div>
                        <span className="font-mono" style={{ fontSize: "0.82rem", fontWeight: 600 }}>
                          {v.version_label}
                        </span>{" "}
                        <span style={{ fontSize: "0.88rem" }}>— {v.file_name}</span>
                        <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                          effective {v.effective_date}
                          {v.avg_ocr_confidence !== null ? ` · OCR ${v.avg_ocr_confidence}%` : ""}
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", flexWrap: "wrap" }}>
                        {v.has_ocr && <StampBadge label="SCANNED · OCR" variant="ocr" slam={false} />}
                        <StampBadge
                          label={v.status.toUpperCase()}
                          variant={v.status === "active" ? "verified" : "superseded"}
                          slam={false}
                        />
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: "0.24rem 0.55rem", fontSize: "0.75rem" }}
                          onClick={() =>
                            fetchDocumentFile(v.id, v.file_name, true).catch((err) =>
                              setError(err instanceof Error ? err.message : "View failed")
                            )
                          }
                        >
                          <Eye size={13} />
                          <span>View</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ padding: "0.24rem 0.55rem", fontSize: "0.75rem" }}
                          onClick={() =>
                            fetchDocumentFile(v.id, v.file_name, false).catch((err) =>
                              setError(err instanceof Error ? err.message : "Download failed")
                            )
                          }
                        >
                          <Download size={13} />
                          <span>Download</span>
                        </button>
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: "0.24rem 0.55rem", fontSize: "0.75rem" }}
                          onClick={() => setDiffVersionId(v.id)}
                        >
                          <GitCompare size={13} />
                          <span>Diff</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </motion.div>
              )}
            </motion.article>
          );
        })}
      </div>

      {diffVersionId !== null && (
        <DiffViewerModal versionId={diffVersionId} onClose={() => setDiffVersionId(null)} />
      )}
    </div>
  );
}
