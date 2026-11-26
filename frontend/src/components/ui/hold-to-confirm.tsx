import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import { useRef, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Destructive action that needs a deliberate press-and-hold (pointer, Enter or Space).
 * A fill sweeps across while held; letting go early springs it back and does nothing.
 */
export function HoldToConfirm({
  onConfirm, children, label, duration = 0.9, className,
}: { onConfirm: () => void; children: ReactNode; label: string; duration?: number; className?: string }) {
  const progress = useMotionValue(0);
  const width = useTransform(progress, (p) => `${p * 100}%`);
  const ctrl = useRef<ReturnType<typeof animate> | null>(null);
  const holding = useRef(false);

  const start = () => {
    if (holding.current) return;
    holding.current = true;
    ctrl.current?.stop();
    ctrl.current = animate(progress, 1, {
      duration: duration * (1 - progress.get()),
      ease: "linear",
      onComplete: () => { holding.current = false; progress.set(0); onConfirm(); },
    });
  };
  const cancel = () => {
    if (!holding.current) return;
    holding.current = false;
    ctrl.current?.stop();
    ctrl.current = animate(progress, 0, { type: "spring", stiffness: 400, damping: 30 });
  };

  return (
    <button
      type="button"
      aria-label={`${label} (hold to confirm)`}
      title="Hold to delete"
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); start(); } }}
      onKeyUp={(e) => { if (e.key === "Enter" || e.key === " ") cancel(); }}
      className={cn(
        "relative inline-flex h-8 items-center gap-1.5 overflow-hidden rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-critical/10 hover:text-critical",
        className,
      )}
    >
      <motion.span aria-hidden className="absolute inset-y-0 left-0 bg-critical/25" style={{ width }} />
      <span className="relative flex items-center gap-1.5">{children}</span>
    </button>
  );
}
