import { motion } from "framer-motion";
import { useRef, type ReactNode } from "react";

import { useIndicator } from "@/hooks/use-indicator";
import { cn } from "@/lib/utils";

/** Radio group whose selection is a spring "puck" that slides between options (measured, not layoutId). */
export interface Segment<T extends string> { value: T; label: string; icon?: ReactNode; hint?: string }

export function SegmentedControl<T extends string>({
  value, options, onChange, label, className,
}: { value: T; options: Segment<T>[]; onChange: (v: T) => void; label: string; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const idx = options.findIndex((o) => o.value === value);
  const { box, ready } = useIndicator(root, idx >= 0 ? `[data-seg="${idx}"]` : null);

  const onKey = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = (idx + d + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div ref={root} role="radiogroup" aria-label={label} onKeyDown={onKey}
      className={cn("relative grid gap-1 rounded-xl bg-muted p-1", className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {box && (
        <motion.span
          aria-hidden
          className="absolute rounded-lg bg-card shadow-sm ring-1 ring-border-strong"
          initial={false}
          animate={{ ...box }}
          transition={ready ? { type: "spring", stiffness: 520, damping: 34 } : { duration: 0 }}
        />
      )}
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            data-seg={i}
            ref={(el) => { refs.current[i] = el; }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            title={o.hint}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-medium transition-colors",
              on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <motion.span className="relative flex min-w-0 items-center gap-1.5" animate={{ scale: on ? 1 : 0.96 }}>
              {o.icon}
              <span className="truncate">{o.label}</span>
            </motion.span>
          </button>
        );
      })}
    </div>
  );
}
