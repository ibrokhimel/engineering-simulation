import { motion, useMotionTemplate, useMotionValue, useSpring } from "framer-motion";
import type { ButtonHTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Clickable card: a radial spotlight follows the cursor and the card tilts slightly toward it. */
export function SpotlightCard({ children, className, ...rest }: { children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const mx = useMotionValue(-200), my = useMotionValue(-200);
  const rx = useSpring(0, { stiffness: 200, damping: 20 }), ry = useSpring(0, { stiffness: 200, damping: 20 });
  const bg = useMotionTemplate`radial-gradient(220px circle at ${mx}px ${my}px, color-mix(in srgb, var(--brand) 16%, transparent), transparent 70%)`;
  return (
    <motion.button
      type="button"
      {...(rest as object)}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 700 }}
      whileTap={{ scale: 0.98 }}
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        mx.set(e.clientX - r.left); my.set(e.clientY - r.top);
        ry.set(((e.clientX - r.left) / r.width - 0.5) * 6);
        rx.set(-((e.clientY - r.top) / r.height - 0.5) * 6);
      }}
      onMouseLeave={() => { mx.set(-200); my.set(-200); rx.set(0); ry.set(0); }}
      className={cn("group relative overflow-hidden rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-brand/40", className)}
    >
      <motion.span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: bg }} />
      <span className="relative block">{children}</span>
    </motion.button>
  );
}
