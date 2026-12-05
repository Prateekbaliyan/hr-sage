import React, { useRef, useState } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { SPRING_SNAPPY } from "../styles/motion";

interface InkButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "primary" | "danger";
  magnetic?: boolean;
}

interface Ripple {
  id: number;
  x: number;
  y: number;
}

/** Tactile button with ink-ripple on press and subtle pointer magnetic pull for primary CTAs. */
export function InkButton({
  variant = "default",
  magnetic = false,
  className = "",
  children,
  onClick,
  style,
  ...rest
}: InkButtonProps) {
  const reduced = useReducedMotion();
  const btnRef = useRef<HTMLButtonElement>(null);
  const [ripples, setRipples] = useState<Ripple[]>([]);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, SPRING_SNAPPY);
  const y = useSpring(rawY, SPRING_SNAPPY);

  const finePointer =
    typeof window !== "undefined" &&
    window.matchMedia?.("(pointer: fine)").matches;

  function handleMouseMove(e: React.MouseEvent<HTMLButtonElement>) {
    if (!magnetic || reduced || !finePointer || !btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const dx = ((e.clientX - rect.left) / rect.width - 0.5) * 6;
    const dy = ((e.clientY - rect.top) / rect.height - 0.5) * 4;
    rawX.set(dx);
    rawY.set(dy);
  }

  function handleMouseLeave() {
    rawX.set(0);
    rawY.set(0);
  }

  function handleClick(e: React.MouseEvent<HTMLButtonElement>) {
    if (!reduced && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const id = Date.now() + Math.random();
      setRipples((prev) => [...prev, { id, x: e.clientX - rect.left, y: e.clientY - rect.top }]);
      setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== id));
      }, 520);
    }
    onClick?.(e);
  }

  const variantClass =
    variant === "primary" ? "btn btn-primary" : variant === "danger" ? "btn btn-danger" : "btn";

  return (
    <motion.button
      ref={btnRef}
      style={{ position: "relative", overflow: "hidden", x, y, ...style }}
      whileTap={reduced ? undefined : { scale: 0.97 }}
      transition={SPRING_SNAPPY}
      className={`${variantClass} ${className}`.trim()}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
      {...(rest as Record<string, unknown>)}
    >
      {ripples.map((r) => (
        <span
          key={r.id}
          aria-hidden="true"
          className="ink-ripple"
          style={{ left: r.x, top: r.y }}
        />
      ))}
      <span style={{ position: "relative", zIndex: 1, display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
        {children}
      </span>
    </motion.button>
  );
}
