import { AnimatePresence, motion } from "framer-motion";
import { forwardRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Primary action. Idle: a light sweep crosses it on hover. Click: a ripple grows
 * from the pointer. Busy: a thin progress sweep along the bottom edge plus a spinner; the label swaps with a vertical slide.
 */
interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  busy?: boolean;
  busyLabel?: ReactNode;
  icon?: ReactNode;
}

export const ShimmerButton = forwardRef<HTMLButtonElement, Props>(({ busy, busyLabel, icon, children, className, onClick, ...rest }, ref) => {
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([]);
  return (
    <button
      ref={ref}
      {...rest}
      aria-busy={busy || undefined}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const id = performance.now();
        setRipples((p) => [...p, { id, x: e.clientX - r.left, y: e.clientY - r.top }]);
        setTimeout(() => setRipples((p) => p.filter((q) => q.id !== id)), 650);
        onClick?.(e);
      }}
      className={cn(
        "group relative isolate inline-flex h-11 items-center justify-center gap-2 overflow-hidden rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground",
        "shadow-[inset_0_1px_0_rgba(255,255,255,.18),0_1px_2px_rgba(0,0,0,.12)] transition-[transform,filter] hover:brightness-110 active:scale-[0.98] disabled:cursor-wait",
        className,
      )}
    >
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-1/3 -translate-x-[120%] bg-gradient-to-r from-transparent via-white/35 to-transparent group-hover:animate-[shine_0.9s_ease]" />
      {busy && (
        <motion.span aria-hidden className="pointer-events-none absolute bottom-0 left-0 h-[3px] w-1/3 rounded-full bg-primary-foreground/70"
          initial={{ x: "-100%" }} animate={{ x: "300%" }} transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }} />
      )}
      {ripples.map((r) => (
        <motion.span key={r.id} aria-hidden className="pointer-events-none absolute size-4 rounded-full bg-white/40"
          style={{ left: r.x - 8, top: r.y - 8 }} initial={{ scale: 0, opacity: 0.7 }} animate={{ scale: 18, opacity: 0 }} transition={{ duration: 0.6, ease: "easeOut" }} />
      ))}
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={busy ? "busy" : "idle"} className="relative flex items-center gap-2"
          initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -14, opacity: 0 }} transition={{ type: "spring", stiffness: 500, damping: 34 }}>
          {busy ? (
            <>
              <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />
              {busyLabel}
            </>
          ) : (
            <>{icon}{children}</>
          )}
        </motion.span>
      </AnimatePresence>
    </button>
  );
});
ShimmerButton.displayName = "ShimmerButton";
