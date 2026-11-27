import { AnimatePresence, motion } from "framer-motion";
import { RefreshCw, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";

import { Card } from "@/components/ui/card";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * "Explain in plain words": Claude reads the finished run (inputs, summary, checks, warnings)
 * and writes a short explanation. The solver numbers above stay the source of truth;
 * the explanation is cached per run on the server, so reopening a run costs nothing.
 */
interface Explanation { headline: string; what_happens: string; is_it_safe: string; can_we_trust_it: string; try_next: string[]; model: string }
type State = { kind: "idle" } | { kind: "loading" } | { kind: "done"; data: Explanation } | { kind: "error"; message: string };

const SECTIONS: [keyof Explanation, string][] = [
  ["what_happens", "What happens"],
  ["is_it_safe", "Is it safe?"],
  ["can_we_trust_it", "Can we trust it?"],
];

export function AiExplain({ runId, enabled }: { runId: string; enabled: boolean }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  useEffect(() => setState({ kind: "idle" }), [runId]);

  const load = async (refresh = false) => {
    setState({ kind: "loading" });
    const r = await api<Explanation & { detail?: string }>(`/api/runs/${runId}/explain${refresh ? "?refresh=true" : ""}`, { method: "POST" });
    if (r.ok && r.body) setState({ kind: "done", data: r.body });
    else setState({ kind: "error", message: r.body?.detail ?? (r.status === 0 ? "The backend is not responding." : "The AI explanation failed.") });
  };

  if (!enabled) {
    return (
      <p className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
        <Sparkles className="size-3.5" />AI explanations are off. Add ANTHROPIC_API_KEY to .env and restart to turn them on.
      </p>
    );
  }

  return (
    <Card className="relative overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex items-center gap-2 text-sm font-medium">
          <span className="grid size-6 place-items-center rounded-md bg-brand/10 text-brand"><Sparkles className="size-3.5" /></span>
          Explain in plain words
        </div>
        {state.kind === "idle" && (
          <button type="button" onClick={() => load()}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-brand/10 px-3 text-xs font-medium text-brand hover:bg-brand/15">
            <Sparkles className="size-3.5" />Ask Claude
          </button>
        )}
        {state.kind === "done" && (
          <button type="button" onClick={() => load(true)} title="Write a new explanation"
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">
            <RefreshCw className="size-3.5" />Rewrite
          </button>
        )}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {state.kind === "loading" && (
          <motion.div key="loading" aria-live="polite" aria-label="Writing explanation" className="space-y-2 px-5 pb-5"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {[92, 78, 85, 60].map((w, i) => (
              <div key={i} className="relative h-3 overflow-hidden rounded bg-muted" style={{ width: `${w}%` }}>
                <motion.span className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-brand/20 to-transparent"
                  initial={{ x: "-100%" }} animate={{ x: "300%" }} transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.12, ease: "easeInOut" }} />
              </div>
            ))}
          </motion.div>
        )}

        {state.kind === "error" && (
          <motion.div key="error" role="alert" className="flex flex-wrap items-center gap-3 px-5 pb-4 text-sm text-critical"
            initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {state.message}
            <button type="button" onClick={() => load()} className="rounded-md px-2 py-1 text-xs font-medium text-foreground hover:bg-accent">Try again</button>
          </motion.div>
        )}

        {state.kind === "done" && (
          <motion.div key="done" className="px-5 pb-5" initial="hidden" animate="show" exit={{ opacity: 0 }}
            variants={{ show: { transition: { staggerChildren: 0.07 } } }}>
            <motion.p variants={item} className="text-base font-semibold">{state.data.headline}</motion.p>
            <div className="mt-3 grid gap-4 md:grid-cols-3">
              {SECTIONS.map(([k, title]) => (
                <motion.div key={k} variants={item}>
                  <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</div>
                  <p className="mt-1 text-sm leading-relaxed">{state.data[k] as string}</p>
                </motion.div>
              ))}
            </div>
            {state.data.try_next.length > 0 && (
              <motion.div variants={item} className="mt-4">
                <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Try next</div>
                <ul className="mt-1.5 flex flex-wrap gap-2">
                  {state.data.try_next.map((t) => (
                    <li key={t} className={cn("rounded-lg border border-border bg-muted/50 px-2.5 py-1.5 text-xs")}>{t}</li>
                  ))}
                </ul>
              </motion.div>
            )}
            <motion.p variants={item} className="mt-4 text-[11px] text-muted-foreground">
              Written by Claude ({state.data.model}) from this run's numbers. The solver results above are the source of truth.
            </motion.p>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

const item = { hidden: { opacity: 0, y: 6 }, show: { opacity: 1, y: 0 } };
