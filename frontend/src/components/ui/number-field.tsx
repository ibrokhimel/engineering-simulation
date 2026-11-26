import { AnimatePresence, motion, useAnimationControls } from "framer-motion";
import { useEffect, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Compact numeric input with a unit suffix; on error it shakes once and the message unfolds below. */
export function NumberField({ id, label, unit, value, onChange, error, tip }: {
  id: string; label: string; unit: string; value: number | null; onChange: (v: number | null) => void; error?: string; tip?: ReactNode;
}) {
  const shake = useAnimationControls();
  useEffect(() => { if (error) shake.start({ x: [0, -5, 5, -3, 3, 0], transition: { duration: 0.35 } }); }, [error, shake]);
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 flex items-center gap-1 text-xs text-muted-foreground">{label}{tip}</label>
      <motion.div animate={shake}
        className={cn("flex h-9 items-center rounded-lg border border-input bg-card pr-2.5 transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/15",
          error && "border-critical focus-within:border-critical")}>
        <input id={id} type="number" step="any" inputMode="decimal" value={value ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
          aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined}
          className="h-full min-w-0 flex-1 bg-transparent px-2.5 font-mono text-[13px] tabular-nums outline-none" />
        <span className="text-xs text-muted-foreground">{unit}</span>
      </motion.div>
      <AnimatePresence>
        {error && (
          <motion.p id={`${id}-err`} role="alert" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden pt-1 text-xs text-critical">{error}</motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
