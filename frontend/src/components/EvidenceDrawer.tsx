import { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { CitationItem } from "../api/client";
import { SPRING_SOFT } from "../styles/motion";
import { StampBadge } from "./StampBadge";

interface EvidenceDrawerProps {
  citations: CitationItem[];
  activeChunkId: string | null;
  onClose?: () => void;
}

function renderHighlightedPassage(passage: string, highlight: string, reduced: boolean | null) {
  if (!highlight) return passage;
  const idx = passage.indexOf(highlight);
  if (idx === -1) {
    return (
      <>
        <mark className="marker-highlight">{highlight}</mark>
        <div style={{ marginTop: "0.4rem", opacity: 0.85 }}>{passage}</div>
      </>
    );
  }
  return (
    <>
      {passage.slice(0, idx)}
      <motion.mark
        className="marker-highlight"
        initial={reduced ? undefined : { opacity: 0.4 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.45 }}
      >
        {highlight}
      </motion.mark>
      {passage.slice(idx + highlight.length)}
    </>
  );
}

/** Right-hand Evidence Passport card slip with page-flip entrance and perforated edge. */
export function EvidenceDrawer({ citations, activeChunkId, onClose }: EvidenceDrawerProps) {
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});
  const reduced = useReducedMotion();

  useEffect(() => {
    if (activeChunkId && cardRefs.current[activeChunkId]) {
      cardRefs.current[activeChunkId]?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activeChunkId]);

  return (
    <motion.aside
      aria-label="Evidence Passport"
      initial={reduced ? { opacity: 0 } : { opacity: 0, rotateY: -6, x: 14 }}
      animate={{ opacity: 1, rotateY: 0, x: 0 }}
      transition={SPRING_SOFT}
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border-hairline)",
        borderLeft: "2px dashed var(--border-hairline)",
        borderRadius: "var(--radius-sm)",
        padding: "1.1rem 1rem",
        display: "flex",
        flexDirection: "column",
        gap: "0.85rem",
        flex: 1,
        minHeight: 0,
        overflowY: "auto",
        transformOrigin: "left center",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h2 style={{ fontSize: "1.15rem" }}>Evidence Passport</h2>
          <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
            {citations.length} verified reference{citations.length === 1 ? "" : "s"}
          </div>
        </div>
        {onClose && (
          <button type="button" className="btn" style={{ padding: "0.25rem 0.55rem", fontSize: "0.76rem" }} onClick={onClose}>
            Hide
          </button>
        )}
      </div>

      {citations.length === 0 ? (
        <p style={{ fontSize: "0.86rem", color: "var(--ink-muted)" }}>
          Select any citation or ask a policy question to inspect source passages, effective dates,
          and OCR confidence scores.
        </p>
      ) : (
        citations.map((cit, idx) => {
          const isActive = cit.chunk_id === activeChunkId;
          return (
            <motion.article
              key={`${cit.chunk_id}-${idx}`}
              ref={(el) => {
                cardRefs.current[cit.chunk_id] = el;
              }}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SPRING_SOFT, delay: idx * 0.05 }}
              style={{
                background: "var(--bg-paper)",
                border: isActive
                  ? "1.5px solid var(--accent-primary)"
                  : "1px solid var(--border-hairline)",
                borderRadius: "var(--radius-sm)",
                padding: "0.85rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.4rem", flexWrap: "wrap" }}>
                <div>
                  <span className="font-mono" style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--accent-primary)" }}>
                    [{idx + 1}]
                  </span>{" "}
                  <strong style={{ fontSize: "0.92rem" }}>{cit.document_name}</strong>
                </div>
                <div style={{ display: "flex", gap: "0.3rem", flexWrap: "wrap" }}>
                  <StampBadge
                    label={cit.source_type === "External" ? "EXTERNAL SOURCE" : "INTERNAL"}
                    variant={cit.source_type === "External" ? "external" : "verified"}
                    slam={false}
                  />
                  {cit.ocr && (
                    <StampBadge
                      label={`SCANNED · OCR ${cit.ocr_confidence !== null ? `${cit.ocr_confidence}%` : ""}`}
                      variant={cit.ocr_confidence !== null && cit.ocr_confidence < 70 ? "escalated" : "ocr"}
                      slam={false}
                    />
                  )}
                  {cit.status === "superseded" && <StampBadge label="SUPERSEDED" variant="superseded" slam={false} />}
                </div>
              </div>

              <div className="font-mono" style={{ fontSize: "0.72rem", color: "var(--ink-muted)", marginTop: "0.35rem" }}>
                {cit.version} · {cit.section} · p.{cit.page} · eff. {cit.effective_date} · suff {(cit.sufficiency_score * 100).toFixed(0)}%
              </div>

              <span className="handwritten-note" style={{ marginTop: "0.25rem" }}>
                from {cit.version}, eff. {cit.effective_date}
              </span>

              <p style={{ fontSize: "0.86rem", marginTop: "0.45rem", marginBottom: 0, lineHeight: 1.5 }}>
                {renderHighlightedPassage(cit.passage, cit.highlighted_sentence, reduced)}
              </p>

              {cit.url && (
                <div style={{ marginTop: "0.45rem", fontSize: "0.78rem" }}>
                  <a href={cit.url} target="_blank" rel="noreferrer">
                    Open official source ↗
                  </a>
                </div>
              )}
            </motion.article>
          );
        })
      )}
    </motion.aside>
  );
}
