import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { AlertTriangle, RefreshCw, X } from "lucide-react";
import { apiFetch, getStoredToken, OcrPreview } from "../api/client";
import { showStampToast } from "../context/UiContext";
import { SPRING_SNAPPY } from "../styles/motion";
import { PaperSkeleton } from "./PaperSkeleton";
import { StampBadge } from "./StampBadge";

interface OcrPreviewModalProps {
  versionId: number;
  onClose: () => void;
  onUpdated: () => void;
}

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";

/** 3-Pane OCR Inspector: thumbnails left, live file preview center, synchronized text right. */
export function OcrPreviewModal({ versionId, onClose, onUpdated }: OcrPreviewModalProps) {
  const [preview, setPreview] = useState<OcrPreview | null>(null);
  const [selectedPage, setSelectedPage] = useState<number>(1);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [rerunning, setRerunning] = useState(false);
  const [dpi, setDpi] = useState(300);
  const [language, setLanguage] = useState("eng");
  const [error, setError] = useState<string | null>(null);
  const reduced = useReducedMotion();

  const textScrollRef = useRef<HTMLPreElement>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const syncingRef = useRef(false);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<OcrPreview>(`/api/documents/versions/${versionId}/ocr-preview`);
      setPreview(data);
      setSelectedPage(data.pages[0]?.page_number ?? 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load OCR preview");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    loadAll();
    const token = getStoredToken();
    let createdUrl: string | null = null;
    fetch(`${API_BASE}/api/documents/versions/${versionId}/download?inline=true`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (blob) {
          createdUrl = URL.createObjectURL(blob);
          setBlobUrl(createdUrl);
        }
      })
      .catch(() => {});

    return () => {
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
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
      showStampToast(
        "OCR RE-INDEXED",
        updated.low_ocr_warning ? "clarify" : "verified",
        `Avg confidence: ${updated.avg_ocr_confidence ?? "N/A"}%`
      );
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to re-run OCR");
    } finally {
      setRerunning(false);
    }
  }

  function syncScroll(source: "preview" | "text") {
    if (syncingRef.current || !previewScrollRef.current || !textScrollRef.current) return;
    syncingRef.current = true;
    const from = source === "preview" ? previewScrollRef.current : textScrollRef.current;
    const to = source === "preview" ? textScrollRef.current : previewScrollRef.current;
    const ratio = from.scrollTop / Math.max(1, from.scrollHeight - from.clientHeight);
    to.scrollTop = ratio * Math.max(0, to.scrollHeight - to.clientHeight);
    requestAnimationFrame(() => {
      syncingRef.current = false;
    });
  }

  const activePageObj = preview?.pages.find((p) => p.page_number === selectedPage) ?? preview?.pages[0];
  const hasZeroConf = Boolean(
    preview?.pages.some((p) => p.ocr && (p.ocr_confidence === null || p.ocr_confidence <= 0))
  );
  const showLowAlert = Boolean(preview?.low_ocr_warning || hasZeroConf);
  const ext = (preview?.file_name.split(".").pop() || "").toLowerCase();

  return (
    <div
      className="cmdk-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="3-Pane Extraction and OCR Inspector"
      style={{ padding: "1rem", alignItems: "center" }}
      onClick={onClose}
    >
      <motion.div
        className="paper-panel"
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={SPRING_SNAPPY}
        style={{
          maxWidth: "1120px",
          width: "100%",
          maxHeight: "90vh",
          overflowY: "auto",
          padding: "1.25rem",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
          <div>
            <h2 style={{ fontSize: "1.35rem" }}>Extraction &amp; OCR Inspector</h2>
            {preview && (
              <div className="font-mono" style={{ fontSize: "0.76rem", color: "var(--ink-muted)" }}>
                {preview.file_name} · avg OCR confidence:{" "}
                {preview.avg_ocr_confidence !== null ? `${preview.avg_ocr_confidence}%` : "N/A (native text)"}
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
            <button type="button" className="btn" style={{ marginTop: "0.5rem" }} onClick={loadAll}>
              Retry
            </button>
          </div>
        )}

        {preview && (
          <>
            {/* Prominent Paper-Note Low Confidence / 0% Warning */}
            {showLowAlert && (
              <div
                role="alert"
                style={{
                  marginTop: "0.9rem",
                  padding: "0.85rem 1rem",
                  background: "color-mix(in srgb, var(--accent-terracotta) 10%, var(--bg-paper))",
                  border: "1.5px solid var(--accent-terracotta)",
                  borderLeft: "4px solid var(--accent-terracotta)",
                  borderRadius: "var(--radius-sm)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "0.75rem",
                }}
              >
                <div style={{ display: "flex", gap: "0.65rem", alignItems: "flex-start" }}>
                  <AlertTriangle size={20} style={{ color: "var(--accent-terracotta)", flexShrink: 0, marginTop: "2px" }} />
                  <div>
                    <strong style={{ color: "var(--accent-terracotta)" }}>
                      {hasZeroConf
                        ? "Critical OCR Readability Issue (0% Confidence Page Detected)"
                        : `Low OCR Confidence Warning (${preview.avg_ocr_confidence}% < ${preview.low_confidence_threshold}%)`}
                    </strong>
                    <div style={{ fontSize: "0.84rem", marginTop: "0.15rem" }}>
                      Verification Agent will abstain/escalate rather than trust low-confidence scans. Try re-running OCR at 300–450 DPI.
                    </div>
                  </div>
                </div>
                <button type="button" className="btn btn-danger" onClick={handleRerun} disabled={rerunning}>
                  <RefreshCw size={14} />
                  <span>{rerunning ? "Re-running..." : "Re-run OCR Now"}</span>
                </button>
              </div>
            )}

            {/* Per-Page Confidence Heat Strip + DPI/Language Controls */}
            <div
              style={{
                marginTop: "0.9rem",
                padding: "0.7rem 0.85rem",
                background: "var(--bg-inset)",
                border: "1px solid var(--border-hairline)",
                borderRadius: "var(--radius-sm)",
                display: "flex",
                flexWrap: "wrap",
                gap: "0.85rem",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                <span className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                  CONFIDENCE HEAT STRIP:
                </span>
                {preview.pages.map((p) => {
                  const conf = p.ocr ? p.ocr_confidence ?? 0 : 100;
                  const barColor = !p.ocr
                    ? "var(--accent-primary)"
                    : conf >= 85
                    ? "var(--accent-primary)"
                    : conf >= preview.low_confidence_threshold
                    ? "var(--accent-mustard)"
                    : "var(--accent-terracotta)";
                  return (
                    <button
                      key={p.page_number}
                      type="button"
                      onClick={() => setSelectedPage(p.page_number)}
                      className="btn"
                      style={{
                        padding: "0.22rem 0.5rem",
                        fontSize: "0.72rem",
                        borderBottom: `3px solid ${barColor}`,
                        fontWeight: p.page_number === selectedPage ? 700 : 500,
                      }}
                    >
                      p.{p.page_number}: {p.ocr ? `${conf}%` : "Native"}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                <select
                  aria-label="OCR DPI"
                  className="input-field"
                  style={{ width: "auto", padding: "0.28rem 0.45rem", fontSize: "0.8rem" }}
                  value={dpi}
                  onChange={(e) => setDpi(Number(e.target.value))}
                >
                  <option value={150}>150 DPI</option>
                  <option value={240}>240 DPI</option>
                  <option value={300}>300 DPI</option>
                  <option value={450}>450 DPI</option>
                </select>
                <select
                  aria-label="OCR Language"
                  className="input-field"
                  style={{ width: "auto", padding: "0.28rem 0.45rem", fontSize: "0.8rem" }}
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                >
                  <option value="eng">English (eng)</option>
                  <option value="hin">Hindi (hin)</option>
                  <option value="eng+hin">English + Hindi</option>
                </select>
                <button type="button" className="btn btn-primary" style={{ padding: "0.3rem 0.65rem", fontSize: "0.8rem" }} onClick={handleRerun} disabled={rerunning}>
                  {rerunning ? "Running..." : "Re-run OCR"}
                </button>
              </div>
            </div>

            {/* 3-Pane Inspector */}
            <div className="ocr-three-pane" style={{ marginTop: "0.9rem" }}>
              {/* Pane 1: Page Thumbnails */}
              <div className="ocr-thumb-rail">
                <div className="font-mono" style={{ fontSize: "0.7rem", color: "var(--ink-muted)", marginBottom: "0.35rem" }}>
                  PAGES ({preview.pages.length})
                </div>
                {preview.pages.map((p) => (
                  <button
                    key={p.page_number}
                    type="button"
                    onClick={() => setSelectedPage(p.page_number)}
                    className="paper-panel"
                    style={{
                      padding: "0.5rem",
                      textAlign: "left",
                      cursor: "pointer",
                      border:
                        p.page_number === selectedPage
                          ? "1.5px solid var(--accent-primary)"
                          : "1px solid var(--border-hairline)",
                    }}
                  >
                    <div className="font-mono" style={{ fontSize: "0.74rem", fontWeight: 600 }}>
                      Page {p.page_number}
                    </div>
                    <div className="font-mono" style={{ fontSize: "0.68rem", color: "var(--ink-muted)" }}>
                      {p.ocr ? `OCR ${p.ocr_confidence ?? 0}%` : "Native text"} · {p.char_count}c
                    </div>
                  </button>
                ))}
              </div>

              {/* Pane 2: Source File Preview */}
              <div
                ref={previewScrollRef}
                onScroll={() => syncScroll("preview")}
                className="paper-panel"
                style={{ padding: "0.65rem", height: "420px", overflowY: "auto" }}
              >
                <div className="font-mono" style={{ fontSize: "0.7rem", color: "var(--ink-muted)", marginBottom: "0.4rem" }}>
                  ORIGINAL FILE PREVIEW
                </div>
                {!blobUrl ? (
                  <p style={{ fontSize: "0.84rem", color: "var(--ink-muted)" }}>Loading source file...</p>
                ) : ext === "pdf" ? (
                  <iframe
                    title={`PDF preview page ${selectedPage}`}
                    src={`${blobUrl}#page=${selectedPage}`}
                    style={{ width: "100%", height: "365px", border: "1px solid var(--border-hairline)" }}
                  />
                ) : ["png", "jpg", "jpeg"].includes(ext) ? (
                  <img
                    src={blobUrl}
                    alt={preview.file_name}
                    style={{ maxWidth: "100%", height: "auto", border: "1px solid var(--border-hairline)" }}
                  />
                ) : (
                  <div style={{ padding: "1rem", fontSize: "0.84rem", color: "var(--ink-muted)" }}>
                    DOCX preview is rendered as extracted text in the right pane. Use Download to open in Word.
                  </div>
                )}
              </div>

              {/* Pane 3: Synchronized Extracted Text */}
              <div className="paper-panel" style={{ padding: "0.65rem", height: "420px", display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.4rem", marginBottom: "0.4rem" }}>
                  <span className="font-mono" style={{ fontSize: "0.7rem", color: "var(--ink-muted)" }}>
                    PAGE {activePageObj?.page_number ?? 1} TEXT (PAGE-LEVEL CONFIDENCE)
                  </span>
                  {activePageObj && (
                    <StampBadge
                      label={
                        activePageObj.ocr
                          ? `OCR ${activePageObj.ocr_confidence ?? 0}%`
                          : "NATIVE"
                      }
                      variant={
                        !activePageObj.ocr
                          ? "verified"
                          : (activePageObj.ocr_confidence ?? 0) < preview.low_confidence_threshold
                          ? "escalated"
                          : "ocr"
                      }
                      slam={false}
                    />
                  )}
                </div>
                <pre
                  ref={textScrollRef}
                  onScroll={() => syncScroll("text")}
                  className="font-mono"
                  style={{
                    flex: 1,
                    margin: 0,
                    overflowY: "auto",
                    whiteSpace: "pre-wrap",
                    fontSize: "0.78rem",
                    background: "var(--bg-paper)",
                    padding: "0.65rem",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  {activePageObj?.text || "(No text extracted on this page)"}
                </pre>
              </div>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
}
