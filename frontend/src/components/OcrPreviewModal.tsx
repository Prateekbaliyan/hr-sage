import { useEffect, useState } from "react";
import { apiFetch, OcrPreview } from "../api/client";
import { StampBadge } from "./StampBadge";

interface OcrPreviewModalProps {
  versionId: number;
  onClose: () => void;
  onUpdated: () => void;
}

export function OcrPreviewModal({ versionId, onClose, onUpdated }: OcrPreviewModalProps) {
  const [preview, setPreview] = useState<OcrPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [rerunning, setRerunning] = useState(false);
  const [dpi, setDpi] = useState(300);
  const [language, setLanguage] = useState("eng");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<OcrPreview>(`/api/documents/versions/${versionId}/ocr-preview`)
      .then(setPreview)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load preview"))
      .finally(() => setLoading(false));
  }, [versionId]);

  async function handleRerun() {
    setRerunning(true);
    setError(null);
    try {
      const updated = await apiFetch<OcrPreview>(
        `/api/documents/versions/${versionId}/rerun-ocr`,
        {
          method: "POST",
          body: JSON.stringify({ ocr_dpi: dpi, ocr_language: language, min_chars_per_page: 50 }),
        }
      );
      setPreview(updated);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to re-run OCR");
    } finally {
      setRerunning(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Page Extraction and OCR Preview"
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
        style={{
          maxWidth: "820px",
          width: "100%",
          maxHeight: "88vh",
          overflowY: "auto",
          padding: "1.4rem",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
          <div>
            <h2 style={{ fontSize: "1.3rem" }}>Extraction &amp; OCR Preview</h2>
            {preview && (
              <div className="font-mono" style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                {preview.file_name} · avg confidence:{" "}
                {preview.avg_ocr_confidence !== null ? `${preview.avg_ocr_confidence}%` : "N/A (native text)"}
              </div>
            )}
          </div>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>

        {loading && <p style={{ color: "var(--ink-muted)" }}>Inspecting pages...</p>}
        {error && <p style={{ color: "var(--accent-terracotta)" }}>{error}</p>}

        {preview && (
          <>
            {preview.low_ocr_warning && (
              <div
                role="alert"
                style={{
                  marginTop: "0.9rem",
                  padding: "0.7rem 0.9rem",
                  border: "1px solid var(--accent-terracotta)",
                  color: "var(--accent-terracotta)",
                  borderRadius: "var(--radius-sm)",
                  fontSize: "0.88rem",
                }}
              >
                <strong>Low OCR confidence warning:</strong> Average confidence (
                {preview.avg_ocr_confidence}%) is below the {preview.low_confidence_threshold}%
                threshold. Try re-running OCR at higher DPI before relying on this file.
              </div>
            )}

            <div
              style={{
                marginTop: "1rem",
                padding: "0.75rem",
                background: "var(--bg-inset)",
                border: "1px solid var(--border-hairline)",
                borderRadius: "var(--radius-sm)",
                display: "flex",
                flexWrap: "wrap",
                gap: "0.75rem",
                alignItems: "center",
              }}
            >
              <label style={{ fontSize: "0.84rem" }}>
                DPI:{" "}
                <select
                  className="input-field"
                  style={{ width: "auto", padding: "0.3rem 0.5rem" }}
                  value={dpi}
                  onChange={(e) => setDpi(Number(e.target.value))}
                >
                  <option value={150}>150 DPI</option>
                  <option value={240}>240 DPI</option>
                  <option value={300}>300 DPI</option>
                  <option value={450}>450 DPI</option>
                </select>
              </label>
              <label style={{ fontSize: "0.84rem" }}>
                Language:{" "}
                <select
                  className="input-field"
                  style={{ width: "auto", padding: "0.3rem 0.5rem" }}
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                >
                  <option value="eng">English (eng)</option>
                  <option value="hin">Hindi (hin)</option>
                  <option value="eng+hin">English + Hindi</option>
                </select>
              </label>
              <button type="button" className="btn btn-primary" onClick={handleRerun} disabled={rerunning}>
                {rerunning ? "Re-running OCR..." : "Re-run OCR & Re-index"}
              </button>
            </div>

            <div style={{ marginTop: "1rem", display: "flex", flexDirection: "column", gap: "0.85rem" }}>
              {preview.pages.map((p) => (
                <div
                  key={p.page_number}
                  style={{
                    border: "1px solid var(--border-hairline)",
                    borderRadius: "var(--radius-sm)",
                    padding: "0.8rem",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.4rem" }}>
                    <span className="font-mono" style={{ fontSize: "0.8rem", fontWeight: 600 }}>
                      Page {p.page_number} · {p.char_count} chars
                    </span>
                    <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                      {p.ocr ? (
                        <StampBadge
                          label={`SCANNED · OCR ${p.ocr_confidence ?? 0}% (${p.ocr_engine})`}
                          variant={
                            (p.ocr_confidence ?? 0) < preview.low_confidence_threshold
                              ? "escalated"
                              : "ocr"
                          }
                        />
                      ) : (
                        <StampBadge label="NATIVE TEXT" variant="verified" />
                      )}
                    </div>
                  </div>
                  <pre
                    className="font-mono"
                    style={{
                      whiteSpace: "pre-wrap",
                      fontSize: "0.78rem",
                      marginTop: "0.6rem",
                      marginBottom: 0,
                      maxHeight: "200px",
                      overflowY: "auto",
                      background: "var(--bg-paper)",
                      padding: "0.6rem",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    {p.text || "(No text extracted)"}
                  </pre>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
