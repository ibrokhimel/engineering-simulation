import { AnimatePresence, motion } from "framer-motion";
import { useRef, useState, type ReactNode } from "react";

import { useIndicator } from "@/hooks/use-indicator";
import { cn } from "@/lib/utils";

/**
 * Tab bar with two layers of motion: a soft hover "ghost" that follows the pointer
 * between tabs, and a spring underline that travels to the selected tab.
 * Both are measured inside the bar (useIndicator), so page shifts never move them.
 */
export interface TabItem<T extends string> { value: T; label: string; icon?: ReactNode; badge?: ReactNode; disabled?: boolean }

export function AnimatedTabs<T extends string>({
  value, items, onChange, className,
}: { value: T; items: TabItem<T>[]; onChange: (v: T) => void; className?: string }) {
  const [hover, setHover] = useState<T | null>(null);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const root = useRef<HTMLDivElement>(null);
  const line = useIndicator(root, `[data-tab="${value}"]`);
  const ghost = useIndicator(root, hover ? `[data-tab="${hover}"]` : null);
  const ghostShown = useRef(false); // first frame of a hover appears in place, then glides between tabs
  const glide = ghostShown.current;
  ghostShown.current = !!ghost.box;

  const onKey = (e: React.KeyboardEvent) => {
    const enabled = items.filter((t) => !t.disabled);
    const i = enabled.findIndex((t) => t.value === value);
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const next = enabled[(i + d + enabled.length) % enabled.length];
    onChange(next.value);
    refs.current[next.value]?.focus();
  };

  return (
    <div ref={root} role="tablist" onKeyDown={onKey} onMouseLeave={() => setHover(null)}
      className={cn("relative flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
      <AnimatePresence>
        {ghost.box && (
          <motion.span key="ghost" aria-hidden className="pointer-events-none absolute rounded-lg bg-accent/70"
            initial={{ opacity: 0, left: ghost.box.left, width: ghost.box.width, top: 6, height: ghost.box.height - 12 }}
            animate={{ opacity: 1, left: ghost.box.left, width: ghost.box.width, top: 6, height: ghost.box.height - 12 }}
            exit={{ opacity: 0 }}
            transition={glide ? { type: "spring", stiffness: 500, damping: 40 } : { duration: 0.12 }} />
        )}
      </AnimatePresence>
      {line.box && (
        <motion.span aria-hidden className="pointer-events-none absolute bottom-0 h-0.5 rounded-full bg-brand" initial={false}
          animate={{ left: line.box.left + 8, width: line.box.width - 16 }}
          transition={line.ready ? { type: "spring", stiffness: 420, damping: 32 } : { duration: 0 }} />
      )}
      {items.map((t) => {
        const on = t.value === value;
        return (
          <button
            key={t.value}
            data-tab={t.value}
            ref={(el) => { refs.current[t.value] = el; }}
            role="tab"
            type="button"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            disabled={t.disabled}
            onMouseEnter={() => setHover(t.disabled ? null : t.value)}
            onClick={() => onChange(t.value)}
            className={cn(
              "relative flex h-11 shrink-0 items-center gap-2 px-2 text-sm font-medium sm:px-3 transition-colors disabled:cursor-not-allowed disabled:opacity-40",
              on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span className="relative flex items-center gap-1.5 sm:gap-2"><span className="max-sm:hidden">{t.icon}</span>{t.label}{t.badge}</span>
          </button>
        );
      })}
    </div>
  );
}
