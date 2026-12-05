/** Shared Framer Motion presets and helpers for HR SAGE. */

export const SPRING_SNAPPY = {
  type: "spring" as const,
  stiffness: 460,
  damping: 32,
  mass: 0.8,
};

export const SPRING_SOFT = {
  type: "spring" as const,
  stiffness: 260,
  damping: 28,
  mass: 1.0,
};

export const SPRING_HEAVY = {
  type: "spring" as const,
  stiffness: 320,
  damping: 26,
  mass: 1.4,
};

export const SPRING_STAMP = {
  type: "spring" as const,
  stiffness: 520,
  damping: 23,
  mass: 0.9,
};

export const EASE_PAPER = [0.22, 1, 0.36, 1] as const;

export const DURATION_FAST = 0.16;
export const DURATION_NORMAL = 0.28;

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export const staggerContainer = (staggerChildren = 0.05) => ({
  hidden: {},
  visible: {
    transition: {
      staggerChildren,
    },
  },
});

export const paperLineVariant = {
  hidden: { opacity: 0, y: 8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: SPRING_SOFT,
  },
};
