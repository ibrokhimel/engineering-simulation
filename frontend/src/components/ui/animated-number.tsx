import { useMotionValueEvent, useReducedMotion, useSpring } from "framer-motion";
import { useEffect, useState } from "react";

import { fmt } from "@/lib/format";

/** Number that rolls to its new value on a spring, so a re-run visibly "counts" to the new result. */
export function AnimatedNumber({ value, sig = 4, className }: { value: number | null | undefined; sig?: number; className?: string }) {
  const reduce = useReducedMotion();
  const target = value ?? 0;
  const spring = useSpring(0, { stiffness: 90, damping: 22, mass: 0.9 });
  const [shown, setShown] = useState(reduce ? target : 0);
  useMotionValueEvent(spring, "change", (v) => setShown(v));
  useEffect(() => {
    if (reduce) { spring.jump(target); setShown(target); } else spring.set(target);
  }, [target, reduce, spring]);
  if (value === null || value === undefined || !Number.isFinite(value)) return <span className={className}>–</span>;
  // Settle on the exact formatted target so the final digits never drift.
  const done = Math.abs(shown - target) <= Math.abs(target) * 1e-4;
  // In-between frames use the target's decimal places, so 0.000001 never shows as "1e-6".
  const mag = target === 0 ? 0 : Math.floor(Math.log10(Math.abs(target)));
  const dec = Math.min(6, Math.max(0, sig - 1 - mag));
  const text = done ? fmt(target, sig) : (Number(shown.toFixed(dec)) + 0).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  return <span className={className + " tabular-nums"}>{text}</span>;
}
