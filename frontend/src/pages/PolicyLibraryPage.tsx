import { useEffect, useState } from "react";
import { apiFetch, fetchDocumentFile, PolicyDocument } from "../api/client";
import { DiffViewerModal } from "../components/DiffViewer";
import { StampBadge } from "../components/StampBadge";

export function PolicyLibraryPage() {
  const [docs, setDocs] = useState<PolicyDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [diffVersionId, setDiffVersionId] = useState<number | null>(null);

  useEffect(() => {
    apiFetch<PolicyDocument[]>("/api/documents")
      .then(setDocs)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load policies"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.5rem" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem" }}>Policy Library</h1>
          <p style={{ color: "var(--ink-muted)", marginTop: "0.25rem" }}>
            Documents visible for your role and employment tier (filtered by backend RBAC).
          </p>
        </div>
        <span className="font-mono" style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
          {docs.length} accessible policy files
        </span>
      </div>

      <hr className="ledger-rule" />

      {loading && <p style={{ color: "var(--ink-muted)" }}>Loading policy catalog...</p>}
      {error && <p style={{ color: "var(--accent-terracotta)" }}>{error}</p>}

      <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
        {docs.map((doc) => (
          <article key={doc.id} className="paper-panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
              <div>
                <h2 style={{ fontSize: "1.15rem" }}>{doc.title}</h2>
                <div className="font-mono" style={{ fontSize: "0.76rem", color: "var(--ink-muted)", marginTop: "0.2rem" }}>
                  domain: {doc.domain} · access: {doc.access_level}
                </div>
              </div>
            </div>

            <div style={{ marginTop: "0.75rem", display: "flex", flexDirection: "column", gap: "0.45rem" }}>
              {doc.versions.map((v) => (
                <div
                  key={v.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "0.5rem",
                    paddingTop: "0.45rem",
                    borderTop: "1px dashed var(--border-hairline)",
                  }}
                >
                  <div>
                    <span className="font-mono" style={{ fontSize: "0.82rem", fontWeight: 600 }}>
                      {v.version_label}
                    </span>{" "}
                    <span style={{ fontSize: "0.88rem" }}>— {v.file_name}</span>
                    <span className="font-mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)", marginLeft: "0.6rem" }}>
                      effective {v.effective_date}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", flexWrap: "wrap" }}>
                    {v.has_ocr && <StampBadge label="SCANNED · OCR" variant="ocr" />}
                    <StampBadge
                      label={v.status.toUpperCase()}
                      variant={v.status === "active" ? "verified" : "superseded"}
                    />
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: "0.22rem 0.55rem", fontSize: "0.75rem" }}
                      onClick={() =>
                        fetchDocumentFile(v.id, v.file_name, true).catch((err) =>
                          setError(err instanceof Error ? err.message : "View failed")
                        )
                      }
                    >
                      View
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: "0.22rem 0.55rem", fontSize: "0.75rem" }}
                      onClick={() =>
                        fetchDocumentFile(v.id, v.file_name, false).catch((err) =>
                          setError(err instanceof Error ? err.message : "Download failed")
                        )
                      }
                    >
                      Download
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: "0.22rem 0.55rem", fontSize: "0.75rem" }}
                      onClick={() => setDiffVersionId(v.id)}
                    >
                      Version Diff
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
      {diffVersionId !== null && (
        <DiffViewerModal versionId={diffVersionId} onClose={() => setDiffVersionId(null)} />
      )}
    </div>
  );
}
