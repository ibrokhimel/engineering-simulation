import { AnimatePresence, motion } from "framer-motion";

import type { BeamInput } from "@/lib/api";
import { fmt } from "@/lib/format";

/**
 * Live drafting-style sketch of the problem. The beam's proportions follow L and h,
 * load arrows rain in when the load case changes, and the free end sags a little
 * more as the load grows (a cue only, the real numbers come from the solver).
 */
export function BeamSchematic({ d }: { d: BeamInput }) {
  const L = d.length_mm && d.length_mm > 0 ? d.length_mm : 1;
  const h = d.height_mm && d.height_mm > 0 ? d.height_mm : 1;
  const x0 = 34, bw = 232, cy = 64;
  const bh = Math.max(6, Math.min(48, (bw * h) / L));
  const top = cy - bh / 2;
  const uniform = d.load_case === "uniform";
  const supported = d.support !== "none";
  const loadNorm = Math.min(1, Math.abs(d.load_value ?? 0) / (uniform ? 2.5 : 2500));
  const sag = 4 + loadNorm * 10;
  const beamPath = `M ${x0} ${top} Q ${x0 + bw * 0.6} ${top} ${x0 + bw} ${top + sag} L ${x0 + bw} ${top + sag + bh} Q ${x0 + bw * 0.6} ${top + bh} ${x0} ${top + bh} Z`;
  const arrows = uniform ? Array.from({ length: 9 }, (_, i) => x0 + 8 + (i * (bw - 16)) / 8) : [x0 + bw - 3];
  const dimY = cy + 46;

  return (
    <svg viewBox="0 0 320 124" role="img" aria-label={`Cantilever ${fmt(L)} mm long, ${uniform ? "uniform" : "tip"} load`} className="w-full">
      <defs>
        <marker id="dim" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0 L6 3 L0 6" fill="var(--muted-foreground)" />
        </marker>
      </defs>
      {supported ? (
        <g stroke="var(--muted-foreground)">
          <line x1={x0} y1={14} x2={x0} y2={106} strokeWidth={1.5} stroke="var(--foreground)" />
          {Array.from({ length: 12 }, (_, i) => <line key={i} x1={x0 - 10} y1={22 + i * 8} x2={x0} y2={14 + i * 8} strokeWidth={1} />)}
        </g>
      ) : (
        <text x={x0 - 30} y={cy + 4} fontSize={11} fontFamily="var(--font-mono)" fill="var(--critical)">free</text>
      )}
      <motion.path d={`M ${x0} ${top} L ${x0 + bw} ${top} L ${x0 + bw} ${top + bh} L ${x0} ${top + bh} Z`} fill="none"
        stroke="var(--muted-foreground)" strokeDasharray="3 3" strokeWidth={1} animate={{ d: `M ${x0} ${top} L ${x0 + bw} ${top} L ${x0 + bw} ${top + bh} L ${x0} ${top + bh} Z` }} />
      <motion.path animate={{ d: beamPath }} transition={{ type: "spring", stiffness: 140, damping: 18 }}
        fill="color-mix(in srgb, var(--brand) 14%, transparent)" stroke="var(--brand)" strokeWidth={1.5} />
      <AnimatePresence mode="popLayout">
        {arrows.map((x, i) => (
          <motion.g key={`${d.load_case}-${i}`} initial={{ y: -18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ delay: i * 0.03, type: "spring", stiffness: 380, damping: 20 }} stroke="var(--foreground)" strokeWidth={2} fill="none">
            <line x1={x} y1={top - (uniform ? 20 : 30)} x2={x} y2={top - 4} />
            <path d={`M${x - 4} ${top - 9} L${x} ${top - 3} L${x + 4} ${top - 9}`} />
          </motion.g>
        ))}
      </AnimatePresence>
      {uniform && <line x1={x0 + 8} y1={top - 20} x2={x0 + bw - 8} y2={top - 20} stroke="var(--foreground)" strokeWidth={2} />}
      <g stroke="var(--muted-foreground)" strokeWidth={1}>
        <line x1={x0} y1={dimY - 4} x2={x0} y2={dimY + 4} />
        <line x1={x0 + bw} y1={dimY - 4} x2={x0 + bw} y2={dimY + 4} />
        <line x1={x0} y1={dimY} x2={x0 + bw} y2={dimY} markerStart="url(#dim)" markerEnd="url(#dim)" />
      </g>
      <text x={x0 + bw / 2} y={dimY + 14} textAnchor="middle" fontSize={11} fontFamily="var(--font-mono)" fill="var(--muted-foreground)">
        L = {fmt(d.length_mm ?? 0)} mm
      </text>
      <text x={x0 + bw + 8} y={cy + 8} fontSize={11} fontFamily="var(--font-mono)" fill="var(--muted-foreground)">h {fmt(d.height_mm ?? 0)}</text>
    </svg>
  );
}
