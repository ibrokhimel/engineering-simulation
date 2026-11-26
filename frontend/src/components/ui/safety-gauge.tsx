import { motion, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { useEffect } from "react";

import { AnimatedNumber } from "@/components/ui/animated-number";

/**
 * Semicircle gauge of stress utilisation (stress / yield). The arc draws itself on a spring,
 * the needle swings to the value with a little overshoot, and faint bands mark the
 * safe / low-margin / failed zones.
 */
const R = 70, CX = 90, CY = 86;
const polar = (t: number, r = R) => {
  const a = Math.PI * (1 - t);
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)] as const;
};
const arc = (t0: number, t1: number) => {
  const [x0, y0] = polar(t0), [x1, y1] = polar(t1);
  return `M ${x0} ${y0} A ${R} ${R} 0 0 1 ${x1} ${y1}`;
};

export function SafetyGauge({ utilisation, safety, tone }: { utilisation: number; safety: number; tone: "good" | "warn" | "critical" }) {
  const reduce = useReducedMotion();
  const t = Math.max(0, Math.min(1, utilisation)); // saturates at 100 % of yield
  const needle = useSpring(0, { stiffness: 70, damping: 11 });
  useEffect(() => { if (reduce) needle.jump(t); else needle.set(t); }, [t, reduce, needle]);
  const x2 = useTransform(needle, (v) => polar(Math.max(-0.03, Math.min(1.03, v)), R - 18)[0]);
  const y2 = useTransform(needle, (v) => polar(Math.max(-0.03, Math.min(1.03, v)), R - 18)[1]);
  const color = `var(--${tone})`;
  return (
    <div className="relative w-[180px] shrink-0" role="img"
      aria-label={`Stress is ${Math.round(utilisation * 100)} percent of yield, safety factor ${safety.toFixed(2)}`}>
      <svg viewBox="0 0 180 96" className="w-full overflow-visible">
        <path d={arc(0, 0.6)} stroke="var(--good)" strokeOpacity={0.18} strokeWidth={12} fill="none" />
        <path d={arc(0.6, 0.85)} stroke="var(--warn)" strokeOpacity={0.22} strokeWidth={12} fill="none" />
        <path d={arc(0.85, 1)} stroke="var(--critical)" strokeOpacity={0.22} strokeWidth={12} fill="none" />
        <motion.path d={arc(0, 1)} stroke={color} strokeWidth={12} strokeLinecap="round" fill="none"
          initial={{ pathLength: 0 }} animate={{ pathLength: Math.max(0.001, t) }}
          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 60, damping: 16 }} />
        <motion.line x1={CX} y1={CY} x2={x2} y2={y2} stroke="var(--foreground)" strokeWidth={2.5} strokeLinecap="round" />
        <circle cx={CX} cy={CY} r={5} fill="var(--foreground)" />
        <text x={CX - R} y={CY + 14} textAnchor="middle" fontSize="10" fill="var(--muted-foreground)" fontFamily="var(--font-mono)">0</text>
        <text x={CX + R} y={CY + 14} textAnchor="middle" fontSize="10" fill="var(--muted-foreground)" fontFamily="var(--font-mono)">yield</text>
      </svg>
      <div className="text-center">
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Safety factor</div>
        <AnimatedNumber value={safety} sig={3} className="text-2xl font-semibold" />
      </div>
    </div>
  );
}
