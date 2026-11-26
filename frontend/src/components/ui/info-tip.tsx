import { AnimatePresence, motion } from "framer-motion";
import { HelpCircle } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

/**
 * Jargon explainer. Moves long explanations out of the layout: a small "?" that opens
 * on hover or keyboard focus, with a blur-and-lift entrance. The bubble is portalled to
 * <body> with fixed coordinates clamped to the viewport, so scroll areas and tables never clip it.
 */
const W = 256;

export function InfoTip({ children, className, side = "top", label = "What is this?" }: { children: ReactNode; className?: string; side?: "top" | "bottom"; label?: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ style: CSSProperties; up: boolean } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    if (!open || !trigger.current) { setPos(null); return; }
    const r = trigger.current.getBoundingClientRect();
    const left = Math.min(window.innerWidth - W - 8, Math.max(8, r.left + r.width / 2 - W / 2));
    const up = side === "top" ? r.top > 140 : window.innerHeight - r.bottom < 140;
    setPos({
      up,
      style: up
        ? { position: "fixed", left, width: W, bottom: window.innerHeight - r.top + 8 }
        : { position: "fixed", left, width: W, top: r.bottom + 8 },
    });
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [open, side]);

  return (
    <span className={cn("relative inline-flex align-middle", className)} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button ref={trigger} type="button" aria-label={label} aria-describedby={open ? id : undefined}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        className="grid size-4 place-items-center rounded-full text-muted-foreground transition-colors hover:text-brand">
        <HelpCircle className="size-3.5" />
      </button>
      {createPortal(
        <AnimatePresence>
          {open && pos && (
            <motion.span id={id} role="tooltip" style={pos.style}
              initial={{ opacity: 0, y: pos.up ? 6 : -6, scale: 0.96, filter: "blur(3px)" }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.16 }}
              className="pointer-events-none z-[90] block rounded-xl border border-border-strong bg-card px-3 py-2.5 text-left text-xs font-normal leading-5 text-foreground shadow-xl shadow-black/10">
              {children}
            </motion.span>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </span>
  );
}
