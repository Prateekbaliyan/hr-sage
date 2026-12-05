import { useEffect, useState } from "react";
import { animate, useReducedMotion } from "motion/react";

interface NumberTickerProps {
  value: number;
  suffix?: string;
  decimals?: number;
}

/** Spring-animated numeric ticker for KPIs, counts, and metric readouts. */
export function NumberTicker({ value, suffix = "", decimals = 0 }: NumberTickerProps) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState<number>(reduced ? value : 0);

  useEffect(() => {
    if (reduced) {
      setDisplay(value);
      return;
    }
    const controls = animate(display, value, {
      type: "spring",
      stiffness: 180,
      damping: 26,
      onUpdate: (latest) => setDisplay(latest),
    });
    return () => controls.stop();
  }, [value, reduced]);

  const formatted = decimals > 0 ? display.toFixed(decimals) : Math.round(display).toString();
  return (
    <span>
      {formatted}
      {suffix}
    </span>
  );
}
