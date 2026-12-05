import { motion, useReducedMotion } from "motion/react";
import { SPRING_STAMP } from "../styles/motion";

export type StampVariant =
  | "verified"
  | "clarify"
  | "escalated"
  | "external"
  | "superseded"
  | "ocr";

interface StampBadgeProps {
  label: string;
  variant: StampVariant;
  slam?: boolean;
}

/** Outlined monospace rubber-stamp badge with one-shot squash-and-settle slam physics. */
export function StampBadge({ label, variant, slam = true }: StampBadgeProps) {
  const reduced = useReducedMotion();

  if (!slam || reduced) {
    return <span className={`stamp-badge stamp-${variant}`}>{label}</span>;
  }

  return (
    <motion.span
      className={`stamp-badge stamp-${variant}`}
      initial={{ scale: 1.42, opacity: 0, rotate: -5.5 }}
      animate={{ scale: 1, opacity: 1, rotate: -1.5 }}
      transition={SPRING_STAMP}
    >
      {label}
    </motion.span>
  );
}
