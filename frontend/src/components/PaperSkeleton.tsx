import { motion, useReducedMotion } from "motion/react";
import { EASE_PAPER } from "../styles/motion";

interface PaperSkeletonProps {
  lines?: number;
  widths?: string[];
}

const DEFAULT_WIDTHS = ["92%", "76%", "88%", "64%", "82%"];

/** Typewriter-line paper skeleton instead of generic grey shimmer blocks. */
export function PaperSkeleton({ lines = 4, widths = DEFAULT_WIDTHS }: PaperSkeletonProps) {
  const reduced = useReducedMotion();

  return (
    <div
      className="paper-panel"
      aria-busy="true"
      aria-label="Loading content"
      style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}
    >
      {Array.from({ length: lines }).map((_, idx) => {
        const w = widths[idx % widths.length];
        return (
          <div key={idx} style={{ width: w, overflow: "hidden" }}>
            <motion.div
              initial={reduced ? { opacity: 0.4 } : { scaleX: 0, opacity: 0.35 }}
              animate={
                reduced
                  ? { opacity: [0.35, 0.7, 0.35] }
                  : { scaleX: 1, opacity: [0.35, 0.85, 0.45] }
              }
              transition={{
                duration: 0.85,
                delay: idx * 0.09,
                ease: EASE_PAPER,
                repeat: Infinity,
                repeatDelay: 0.5,
              }}
              style={{
                height: idx === 0 ? "13px" : "9px",
                transformOrigin: "left center",
                background: "var(--border-hairline)",
                borderRadius: "2px",
              }}
            />
          </div>
        );
      })}
    </div>
  );
}
