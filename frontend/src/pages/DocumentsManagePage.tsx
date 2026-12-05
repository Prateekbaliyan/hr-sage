import React, { useEffect, useState } from "react";
import { apiFetch, DocumentUploadResult, fetchDocumentFile, PolicyDocument } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { DiffViewerModal } from "../components/DiffViewer";
import { OcrPreviewModal } from "../components/OcrPreviewModal";
import { StampBadge } from "../components/StampBadge";

export function DocumentsManagePage({ heading = "Policy Upload & OCR Manager" }: { heading?: string }) {
  const { user } = useAuth();
  const [docs, setDocs] = useState<PolicyDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [indexing, setIndexing] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [domain, setDomain] = useState("benefits_reimbursement");
  const [versionLabel, setVersionLabel] = useState("v1");
  const [effectiveDate, setEffectiveDate] = useState("2026-04-01");
  const [accessLevel, setAccessLevel] = useState("all");
  const [supersedePrev, setSupersedePrev] = useState(true);

  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<DocumentUploadResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewVersionId, setPreviewVersionId] = useState<number | null>(null);
  const [diffVersionId, setDiffVersionId] = useState<number | null>(null);

  async function loadDocs() {
    setLoading(true);
    try {
      const list = await apiFetch<PolicyDocument[]>("/api/documents");
      setDocs(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load documents");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDocs();
  }, []);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError("Please select a PDF, DOCX, PNG, or JPG file.");
      return;
    }
    setUploading(true);
    setError(null);
    setUploadResult(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("title", title);
      form.append("domain", domain);
      form.append("version_label", versionLabel);
      form.append("effective_date", effectiveDate);
      form.append("access_level", accessLevel);
      form.append("supersede_previous", String(supersedePrev));

      const res = await apiFetch<DocumentUploadResult>("/api/documents/upload", {
        method: "POST",
        body: form,
      });
      setUploadResult(res);
      setTitle("");
      setFile(null);
      await loadDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleIndexPending() {
    setIndexing(true);
    setError(null);
    try {
      await apiFetch("/api/documents/index-pending", { method: "POST" });
      await loadDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Indexing failed");
    } finally {
      setIndexing(false);
    }
  }

  async function handleToggleStatus(versionId: number, currentStatus: string) {
    const nextStatus = currentStatus === "active" ? "superseded" : "active";
    try {
      await apiFetch(`/api/documents/versions/${versionId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update version status");
    }
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem" }}>{heading}</h1>
          <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
            Upload PDF, scanned PDF, mixed PDF, DOCX, or image circulars. Scanned pages are OCR&apos;d automatically.
          </p>
        </div>
        <button type="button" className="btn" onClick={handleIndexPending} disabled={indexing}>
          {indexing ? "Indexing..." : "Index Pending Seeded Docs"}
        </button>
      </div>

      <hr className="ledger-rule" />

      <form onSubmit={handleUpload} className="paper-panel" style={{ marginBottom: "1.5rem" }}>
        <h2 style={{ fontSize: "1.15rem", marginBottom: "0.8rem" }}>Upload New Policy or Version</h2>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: "0.85rem",
          }}
        >
          <div>
            <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 500, marginBottom: "0.25rem" }}>
              Document Title
            </label>
            <input
              type="text"
              required
              className="input-field"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Travel Reimbursement Addendum"
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 500, marginBottom: "0.25rem" }}>
              Domain
            </label>
            <select className="input-field" value={domain} onChange={(e) => setDomain(e.target.value)}>
              <option value="leave_attendance">Leave &amp; Attendance</option>
              <option value="benefits_reimbursement">Benefits &amp; Reimbursement</option>
              <option value="onboarding">Onboarding</option>
              <option value="company_procedures">Company Procedures</option>
            </select>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 500, marginBottom: "0.25rem" }}>
              Version
            </label>
            <input
              type="text"
              required
              className="input-field"
              value={versionLabel}
              onChange={(e) => setVersionLabel(e.target.value)}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 500, marginBottom: "0.25rem" }}>
              Effective Date
            </label>
            <input
              type="date"
              required
              className="input-field"
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 500, marginBottom: "0.25rem" }}>
              Access Level
            </label>
            <select className="input-field" value={accessLevel} onChange={(e) => setAccessLevel(e.target.value)}>
              <option value="all">All Staff</option>
              <option value="full_time">Full-Time Only</option>
              <option value="intern">Interns Only</option>
              <option value="hr_only">HR Only</option>
              {user?.role === "admin" && <option value="admin_only">Admin Only</option>}
            </select>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 500, marginBottom: "0.25rem" }}>
              Policy File (PDF / DOCX / PNG / JPG)
            </label>
            <input
              type="file"
              accept=".pdf,.docx,.png,.jpg,.jpeg"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem", marginTop: "0.95rem" }}>
          <label style={{ fontSize: "0.85rem", display: "flex", alignItems: "center", gap: "0.4rem" }}>
            <input
              type="checkbox"
              checked={supersedePrev}
              onChange={(e) => setSupersedePrev(e.target.checked)}
            />
            Supersede previous active version with same title
          </label>
          <button type="submit" className="btn btn-primary" disabled={uploading}>
            {uploading ? "Extracting & Indexing..." : "Upload & Index"}
          </button>
        </div>

        {error && (
          <p role="alert" style={{ color: "var(--accent-terracotta)", marginTop: "0.75rem", marginBottom: 0 }}>
            {error}
          </p>
        )}

        {uploadResult && (
          <div
            style={{
              marginTop: "1rem",
              padding: "0.85rem",
              background: "var(--bg-inset)",
              border: "1px solid var(--border-hairline)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
              <strong>
                Indexed {uploadResult.title} ({uploadResult.version_label}) — {uploadResult.chunk_count} chunks
              </strong>
              <div style={{ display: "flex", gap: "0.4rem" }}>
                {uploadResult.has_ocr ? (
                  <StampBadge
                    label={`SCANNED · OCR ${uploadResult.avg_ocr_confidence ?? 0}%`}
                    variant={uploadResult.low_ocr_warning ? "escalated" : "ocr"}
                  />
                ) : (
                  <StampBadge label="NATIVE TEXT" variant="verified" />
                )}
              </div>
            </div>
            {uploadResult.low_ocr_warning && (
              <p style={{ color: "var(--accent-terracotta)", fontSize: "0.86rem", marginTop: "0.4rem", marginBottom: 0 }}>
                Warning: Average OCR confidence is low. Inspect pages or re-run OCR at higher DPI.
              </p>
            )}
            <div style={{ marginTop: "0.55rem", fontSize: "0.8rem" }} className="font-mono">
              {uploadResult.ocr_pages.map((p) => (
                <div key={p.page_number}>
                  Page {p.page_number}: {p.ocr ? `OCR (${p.ocr_confidence}%, ${p.ocr_engine})` : "Native text"} · {p.char_count} chars
                </div>
              ))}
            </div>
          </div>
        )}
      </form>

      {loading ? (
        <p style={{ color: "var(--ink-muted)" }}>Loading catalog...</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
          {docs.map((doc) => (
            <div key={doc.id} className="paper-panel">
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                <div>
                  <h2 style={{ fontSize: "1.12rem" }}>{doc.title}</h2>
                  <div className="font-mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                    {doc.domain} · access: {doc.access_level}
                  </div>
                </div>
              </div>
              <div style={{ marginTop: "0.65rem", display: "flex", flexDirection: "column", gap: "0.45rem" }}>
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
                      <span className="font-mono" style={{ fontWeight: 600, fontSize: "0.82rem" }}>
                        {v.version_label}
                      </span>{" "}
                      <span>— {v.file_name}</span>
                      <span className="font-mono" style={{ fontSize: "0.75rem", color: "var(--ink-muted)", marginLeft: "0.5rem" }}>
                        {v.effective_date} · {v.is_indexed ? "indexed" : "not indexed"}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: "0.45rem", alignItems: "center", flexWrap: "wrap" }}>
                      {v.has_ocr && (
                        <StampBadge
                          label={`SCANNED · OCR${v.avg_ocr_confidence !== null ? ` ${v.avg_ocr_confidence}%` : ""}`}
                          variant="ocr"
                        />
                      )}
                      <StampBadge
                        label={v.status.toUpperCase()}
                        variant={v.status === "active" ? "verified" : "superseded"}
                      />
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: "0.28rem 0.6rem", fontSize: "0.78rem" }}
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
                        style={{ padding: "0.28rem 0.6rem", fontSize: "0.78rem" }}
                        onClick={() => setPreviewVersionId(v.id)}
                      >
                        Inspect / OCR
                      </button>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: "0.28rem 0.6rem", fontSize: "0.78rem" }}
                        onClick={() => setDiffVersionId(v.id)}
                      >
                        Change Diff
                      </button>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: "0.28rem 0.6rem", fontSize: "0.78rem" }}
                        onClick={() => handleToggleStatus(v.id, v.status)}
                      >
                        {v.status === "active" ? "Supersede" : "Activate"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {previewVersionId !== null && (
        <OcrPreviewModal
          versionId={previewVersionId}
          onClose={() => setPreviewVersionId(null)}
          onUpdated={loadDocs}
        />
      )}
      {diffVersionId !== null && (
        <DiffViewerModal versionId={diffVersionId} onClose={() => setDiffVersionId(null)} />
      )}
    </div>
  );
}
