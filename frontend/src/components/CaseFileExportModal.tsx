import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Check, Copy, Printer, X } from "lucide-react";
import { ChatMessage } from "../api/client";
import { SPRING_SNAPPY } from "../styles/motion";
import { StampBadge } from "./StampBadge";

interface CaseFileExportModalProps {
  question: string;
  message: ChatMessage;
  onClose: () => void;
}

/** Report-friendly single-page printable Case File modal + Copy as JSON (Task 3). */
export function CaseFileExportModal({ question, message, onClose }: CaseFileExportModalProps) {
  const [copied, setCopied] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const citations = message.citations_json ?? [];
  const steps = message.trace_json?.steps ?? [];
  const suff =
    typeof message.trace_json?.verification?.sufficiency_score === "number"
      ? (message.trace_json.verification.sufficiency_score as number)
      : null;

  const exportPayload = {
    case_id: `CASE-${message.id}`,
    timestamp: message.created_at,
    question,
    decision: message.decision,
    sufficiency_score: suff,
    answer: message.content,
    citations,
    trace: steps,
  };

  async function handleCopyJson() {
    await navigator.clipboard.writeText(JSON.stringify(exportPayload, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div
      className="cmdk-backdrop case-export-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Export Case File"
      style={{ padding: "1.25rem", alignItems: "center" }}
      onClick={onClose}
    >
      <motion.div
        className="paper-panel case-export-sheet"
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={SPRING_SNAPPY}
        style={{
          maxWidth: "820px",
          width: "100%",
          maxHeight: "90vh",
          overflowY: "auto",
          padding: "1.6rem",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", marginBottom: "1rem" }}>
          <span className="font-mono" style={{ fontSize: "0.76rem", color: "var(--ink-muted)" }}>
            REPORT CASE FILE · CASE-{message.id}
          </span>
          <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
            <button type="button" className="btn" onClick={handleCopyJson}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? "Copied JSON" : "Copy as JSON"}</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={() => window.print()}>
              <Printer size={14} />
              <span>Print / Save PDF</span>
            </button>
            <button type="button" className="btn" aria-label="Close export modal" onClick={onClose}>
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="case-export-printable">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem", flexWrap: "wrap", borderBottom: "1px solid var(--border-hairline)", paddingBottom: "0.85rem" }}>
            <div>
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                KESTREL SYSTEMS PVT. LTD. · HR SAGE CASE RECORD
              </div>
              <h2 style={{ fontSize: "1.45rem", marginTop: "0.2rem" }}>
                Case File #{message.id}
              </h2>
              <div className="font-mono" style={{ fontSize: "0.74rem", color: "var(--ink-muted)", marginTop: "0.2rem" }}>
                Timestamp: {new Date(message.created_at).toLocaleString()}
                {suff !== null ? ` · Sufficiency: ${Math.round(suff * 100)}%` : ""}
              </div>
            </div>
            <StampBadge
              label={message.decision || "ANSWER"}
              variant={
                message.decision === "ESCALATE"
                  ? "escalated"
                  : message.decision === "CLARIFY"
                  ? "clarify"
                  : "verified"
              }
              slam={false}
            />
          </div>

          <section style={{ marginTop: "1rem" }}>
            <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
              EMPLOYEE QUESTION
            </div>
            <p style={{ fontWeight: 600, marginTop: "0.25rem", marginBottom: 0 }}>{question}</p>
          </section>

          <section style={{ marginTop: "1rem" }}>
            <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
              VERIFIED RESPONSE
            </div>
            <div style={{ marginTop: "0.3rem", whiteSpace: "pre-wrap" }}>{message.content}</div>
          </section>

          {citations.length > 0 && (
            <section style={{ marginTop: "1.1rem" }}>
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)", marginBottom: "0.4rem" }}>
                EVIDENCE PASSPORT CITATIONS ({citations.length})
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
                {citations.map((cit, i) => (
                  <div
                    key={i}
                    style={{
                      border: "1px solid var(--border-hairline)",
                      padding: "0.6rem 0.75rem",
                      borderRadius: "var(--radius-sm)",
                      fontSize: "0.84rem",
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>
                      [{i + 1}] {cit.document_name} ({cit.version}) — {cit.section} · p.{cit.page} · eff.{" "}
                      {cit.effective_date}
                      {cit.ocr ? ` · SCANNED OCR ${cit.ocr_confidence ?? ""}%` : ""}
                      {cit.source_type === "External" ? " · EXTERNAL" : ""}
                    </div>
                    <div style={{ marginTop: "0.25rem", color: "var(--ink-muted)" }}>
                      &ldquo;{cit.highlighted_sentence}&rdquo;
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {steps.length > 0 && (
            <section style={{ marginTop: "1.1rem" }}>
              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)", marginBottom: "0.4rem" }}>
                EXECUTION TRACE ({steps.length} STEPS)
              </div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--border-hairline)", textAlign: "left" }}>
                    <th style={{ padding: "0.3rem" }}>#</th>
                    <th style={{ padding: "0.3rem" }}>Agent</th>
                    <th style={{ padding: "0.3rem" }}>Summary</th>
                    <th style={{ padding: "0.3rem" }}>Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {steps.map((s) => (
                    <tr key={s.step_number} style={{ borderBottom: "1px dashed var(--border-hairline)" }}>
                      <td className="font-mono" style={{ padding: "0.3rem" }}>{s.step_number}</td>
                      <td className="font-mono" style={{ padding: "0.3rem" }}>{s.agent_name}</td>
                      <td style={{ padding: "0.3rem" }}>{s.summary}</td>
                      <td className="font-mono" style={{ padding: "0.3rem" }}>{s.duration_ms} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <div className="font-mono" style={{ marginTop: "1.25rem", paddingTop: "0.65rem", borderTop: "1px solid var(--border-hairline)", fontSize: "0.72rem", color: "var(--ink-muted)" }}>
            Limitation: The assistant supports HR decisions. It does not replace HR approval or legal interpretation. Demo uses synthetic data.
          </div>
        </div>
      </motion.div>
    </div>
  );
}
