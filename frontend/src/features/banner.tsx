import { motion } from "framer-motion";
import { Info, X, XCircle } from "lucide-react";

import { Collapsible } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

export interface BannerData { kind: "error" | "info"; title: string; message?: string; hint?: string; log?: string; stale?: boolean }

/** Problem report: what happened, what to do next, and (folded) the raw solver output. */
export function Banner({ data, onClose }: { data: BannerData; onClose: () => void }) {
  const err = data.kind === "error";
  const I = err ? XCircle : Info;
  return (
    <motion.div role="alert" initial={{ opacity: 0, y: -10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1, x: err ? [0, -6, 6, -3, 3, 0] : 0 }}
      exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.4 }}
      className={cn("rounded-2xl border px-4 py-3", err ? "border-critical/30 bg-critical/8" : "border-brand/30 bg-brand/8")}>
      <div className="flex items-start gap-3">
        <I className={cn("mt-0.5 size-5 shrink-0", err ? "text-critical" : "text-brand")} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">{data.title}</div>
          {data.message && <p className="mt-0.5 text-sm text-muted-foreground">{data.message}</p>}
          {data.hint && <p className="mt-1.5 text-sm"><b>Try:</b> {data.hint}</p>}
          {data.stale && <p className="mt-1.5 text-xs text-muted-foreground">Nothing was saved for this run. Results below, if any, are from an earlier run.</p>}
          {data.log && (
            <Collapsible title={<span className="text-xs text-muted-foreground">Solver output</span>} className="mt-1">
              <pre className="max-h-60 overflow-auto rounded-lg bg-muted p-3 font-mono text-xs">{data.log}</pre>
            </Collapsible>
          )}
        </div>
        <button type="button" onClick={onClose} aria-label="Dismiss" className="grid size-7 place-items-center rounded-lg text-muted-foreground hover:bg-accent">
          <X className="size-4" />
        </button>
      </div>
    </motion.div>
  );
}
