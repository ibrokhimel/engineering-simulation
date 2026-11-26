import { motion } from "framer-motion";

import { cn } from "@/lib/utils";

/**
 * Live pipeline progress. The rail fills on a spring as stages finish; the active node
 * breathes with an expanding ring; finished nodes pop and draw their check mark.
 */
export interface Stage { key: string; label: string }

export function RunStepper({ stages, current, message }: { stages: Stage[]; current: string; message?: string }) {
  const idx = Math.max(0, stages.findIndex((s) => s.key === current));
  const fill = stages.length > 1 ? idx / (stages.length - 1) : 0;
  return (
    <div aria-live="polite" className="rounded-2xl border border-border bg-card p-5">
      <div className="relative mx-3">
        <div className="absolute left-0 right-0 top-[11px] h-0.5 rounded-full bg-muted" />
        <motion.div className="absolute left-0 top-[11px] h-0.5 origin-left rounded-full bg-brand" style={{ right: 0 }}
          initial={{ scaleX: 0 }} animate={{ scaleX: fill }} transition={{ type: "spring", stiffness: 120, damping: 20 }} />
        <ol className="relative flex justify-between">
          {stages.map((s, i) => {
            const done = i < idx, active = i === idx;
            return (
              <li key={s.key} className="flex w-0 flex-col items-center gap-2">
                <motion.span
                  className={cn("relative grid size-6 place-items-center rounded-full border-2 bg-card",
                    done ? "border-brand bg-brand text-primary-foreground" : active ? "border-brand" : "border-border-strong")}
                  animate={{ scale: done ? [1.25, 1] : 1 }} transition={{ duration: 0.3 }}
                >
                  {active && (
                    <motion.span className="absolute inset-0 rounded-full border-2 border-brand"
                      animate={{ scale: [1, 1.9], opacity: [0.6, 0] }} transition={{ duration: 1.2, repeat: Infinity, ease: "easeOut" }} />
                  )}
                  {done ? (
                    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                      <motion.path d="M20 6 9 17l-5-5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.3 }} />
                    </svg>
                  ) : (
                    <span className={cn("size-1.5 rounded-full", active ? "bg-brand" : "bg-border-strong")} />
                  )}
                </motion.span>
                <span className={cn("whitespace-nowrap text-xs font-medium", active ? "text-foreground" : done ? "text-muted-foreground" : "text-muted-foreground/70")}>
                  {s.label}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      {message && (
        <motion.p key={message} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="mt-4 text-center font-mono text-xs text-muted-foreground">
          {message}
        </motion.p>
      )}
    </div>
  );
}
