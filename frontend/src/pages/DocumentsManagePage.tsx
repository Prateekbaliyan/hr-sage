import React, { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { CheckCircle2, Download, GitCompare, ScanText, UploadCloud } from "lucide-react";
import { apiFetch, DocumentUploadResult, fetchDocumentFile, PolicyDocument } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { showStampToast } from "../context/UiContext";
import { DiffViewerModal } from "../components/DiffViewer";
import { InkButton } from "../components/InkButton";
import { OcrPreviewModal } from "../components/OcrPreviewModal";
import { PaperSkeleton } from "../components/PaperSkeleton";
import { StampBadge } from "../components/StampBadge";
import { SPRING_SOFT } from "../styles/motion";

const INGEST_STAGES = ["Upload", "Extract", "OCR", "Chunk", "Embed", "Index"];

export function DocumentsManagePage({ heading = "Policy Upload & OCR Manager" }: { heading?: string }) {
  const { user } = useAuth();
  const reduced = useReducedMotion();

  const [docs, setDocs] = useState<PolicyDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [indexing, setIndexing] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [dragOverPage, setDragOverPage] = useState(false);
  const [title, setTitle] = useState("");
  const [domain, setDomain] = useState("benefits_reimbursement");
  const [versionLabel, setVersionLabel] = useState("v1");
  const [effectiveDate, setEffectiveDate] = useState("2026-04-01");
  const [accessLevel, setAccessLevel] = useState("all");
  const [supersedePrev, setSupersedePrev] = useState(true);

  const [uploading, setUploading] = useState(false);
  const [pipelineStage, setPipelineStage] = useState<number>(-1);
  const [uploadResult, setUploadResult] = useState<DocumentUploadResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewVersionId, setPreviewVersionId] = useState<number | null>(null);
  const [diffVersionId, setDiffVersionId] = useState<number | null>(null);

  async function loadDocs() {
    setLoading(true);
    setError(null);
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

  function pickFile(picked: File | null) {
    if (!picked) return;
    setFile(picked);
    if (!title.trim()) {
      setTitle(picked.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError("Please drop or select a PDF, DOCX, PNG, or JPG file.");
      return;
    }
    setUploading(true);
    setError(null);
    setUploadResult(null);
    setPipelineStage(0);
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

      // Step through completed real pipeline stages
      for (let i = 1; i < INGEST_STAGES.length; i++) {
        setPipelineStage(i);
        if (!reduced) await new Promise((r) => setTimeout(r, 120));
      }

      setUploadResult(res);
      showStampToast(
        res.low_ocr_warning ? "LOW OCR CONFIDENCE" : "INDEXED",
        res.low_ocr_warning ? "escalated" : "verified",
        `${res.title} (${res.version_label}) · ${res.chunk_count} chunks`
      );
      setTitle("");
      setFile(null);
      await loadDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
      setPipelineStage(-1);
    } finally {
      setUploading(false);
    }
  }

  async function handleIndexPending() {
    setIndexing(true);
    setError(null);
    try {
      const res = await apiFetch<{ indexed_versions: number }>("/api/documents/index-pending", {
        method: "POST",
      });
      showStampToast("INDEX SYNCED", "verified", `Indexed ${res.indexed_versions} pending version(s)`);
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
      showStampToast(nextStatus.toUpperCase(), nextStatus === "active" ? "verified" : "superseded");
      await loadDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update version status");
    }
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOverPage(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOverPage(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOverPage(false);
        const dropped = e.dataTransfer.files?.[0] ?? null;
        pickFile(dropped);
      }}
      style={{ position: "relative" }}
    >
      {dragOverPage && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1100,
            background: "color-mix(in srgb, var(--accent-primary) 16%, rgba(20,22,24,0.35))",
            border: "3px dashed var(--accent-primary)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <div className="paper-panel" style={{ padding: "1.5rem 2rem", textAlign: "center" }}>
            <UploadCloud size={32} style={{ color: "var(--accent-primary)" }} />
            <div style={{ fontWeight: 600, fontSize: "1.1rem", marginTop: "0.4rem" }}>
              Drop policy PDF, DOCX, or scan image to stage upload
            </div>
          </div>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: "0.75rem" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem" }}>{heading}</h1>
          <p style={{ color: "var(--ink-muted)", marginTop: "0.2rem" }}>
            Drag a file anywhere on this page or select one below. Scanned pages trigger per-page OCR automatically.
          </p>
        </div>
        <button type="button" className="btn" onClick={handleIndexPending} disabled={indexing}>
          {indexing ? "Indexing..." : "Index Pending Seeded Docs"}
        </button>
      </div>

      <hr className="ledger-rule" />

      <form onSubmit={handleUpload} className="paper-panel" style={{ marginBottom: "1.5rem" }}>
        <div
          style={{
            border: "2px dashed var(--border-hairline)",
            borderRadius: "var(--radius-sm)",
            padding: "1rem",
            background: "var(--bg-paper)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.75rem",
            marginBottom: "1rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
            <UploadCloud size={22} style={{ color: "var(--accent-primary)" }} />
            <div>
              <div style={{ fontWeight: 600, fontSize: "0.92rem" }}>
                {file ? `Staged: ${file.name}` : "Drop PDF / DOCX / PNG / JPG here"}
              </div>
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                Automatic text vs scanned-page detection + Chroma &amp; BM25 indexing
              </div>
            </div>
          </div>
          <input
            type="file"
            accept=".pdf,.docx,.png,.jpg,.jpeg"
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
          />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "0.85rem" }}>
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
          <InkButton type="submit" variant="primary" magnetic disabled={uploading}>
            {uploading ? "Processing pipeline..." : "Upload & Index"}
          </InkButton>
        </div>

        {/* Live Ingestion Pipeline Stepper */}
        {(uploading || uploadResult) && (
          <div style={{ marginTop: "1rem", padding: "0.85rem", background: "var(--bg-inset)", borderRadius: "var(--radius-sm)" }}>
            <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap", alignItems: "center" }}>
              {INGEST_STAGES.map((stage, idx) => {
                const isOcrSkipped = stage === "OCR" && uploadResult && !uploadResult.has_ocr;
                const done = pipelineStage >= idx;
                return (
                  <div
                    key={stage}
                    className="font-mono"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.3rem",
                      padding: "0.24rem 0.55rem",
                      fontSize: "0.73rem",
                      border: `1px solid ${done ? "var(--accent-primary)" : "var(--border-hairline)"}`,
                      borderRadius: "3px",
                      color: isOcrSkipped
                        ? "var(--ink-muted)"
                        : done
                        ? "var(--accent-primary)"
                        : "var(--ink-muted)",
                      background: "var(--bg-surface)",
                    }}
                  >
                    {done && <CheckCircle2 size={12} />}
                    <span>{isOcrSkipped ? "OCR (skipped)" : stage}</span>
                  </div>
                );
              })}
            </div>

            {uploadResult && (
              <div style={{ marginTop: "0.75rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                  <strong>
                    Indexed {uploadResult.title} ({uploadResult.version_label}) — {uploadResult.chunk_count} chunks
                  </strong>
                  {uploadResult.has_ocr ? (
                    <StampBadge
                      label={`SCANNED · OCR ${uploadResult.avg_ocr_confidence ?? 0}%`}
                      variant={uploadResult.low_ocr_warning ? "escalated" : "ocr"}
                    />
                  ) : (
                    <StampBadge label="NATIVE TEXT" variant="verified" />
                  )}
                </div>

                {/* Page thumbnail strip */}
                <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap", marginTop: "0.55rem" }}>
                  {uploadResult.ocr_pages.map((p) => (
                    <div
                      key={p.page_number}
                      className="font-mono"
                      style={{
                        padding: "0.35rem 0.55rem",
                        fontSize: "0.72rem",
                        background: "var(--bg-paper)",
                        border: `1px solid ${p.ocr ? "var(--accent-mustard)" : "var(--border-hairline)"}`,
                        borderRadius: "2px",
                      }}
                    >
                      p.{p.page_number}: {p.ocr ? `OCR ${p.ocr_confidence}%` : "Text"} ({p.char_count}c)
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {error && (
          <p role="alert" style={{ color: "var(--accent-terracotta)", marginTop: "0.75rem", marginBottom: 0 }}>
            {error}
          </p>
        )}
      </form>

      {loading ? (
        <PaperSkeleton lines={5} />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
          {docs.map((doc) => (
            <motion.div
              key={doc.id}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SPRING_SOFT}
              className="paper-panel"
            >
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
                          variant={
                            v.avg_ocr_confidence !== null && v.avg_ocr_confidence < 70
                              ? "escalated"
                              : "ocr"
                          }
                          slam={false}
                        />
                      )}
                      <StampBadge
                        label={v.status.toUpperCase()}
                        variant={v.status === "active" ? "verified" : "superseded"}
                        slam={false}
                      />
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: "0.26rem 0.55rem", fontSize: "0.76rem" }}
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
                        style={{ padding: "0.26rem 0.55rem", fontSize: "0.76rem" }}
                        onClick={() => setPreviewVersionId(v.id)}
                      >
                        <ScanText size={13} />
                        <span>Inspect / OCR</span>
                      </button>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: "0.26rem 0.55rem", fontSize: "0.76rem" }}
                        onClick={() => setDiffVersionId(v.id)}
                      >
                        <GitCompare size={13} />
                        <span>Change Diff</span>
                      </button>
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: "0.26rem 0.55rem", fontSize: "0.76rem" }}
                        onClick={() => handleToggleStatus(v.id, v.status)}
                      >
                        {v.status === "active" ? "Supersede" : "Activate"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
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
