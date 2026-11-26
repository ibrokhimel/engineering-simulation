import { motion } from "framer-motion";
import { ArrowRight, Gauge, Play, SlidersHorizontal } from "lucide-react";

import { SpotlightCard } from "@/components/ui/spotlight-card";
import { SCENARIOS, type Scenario } from "@/lib/scenarios";

const STEPS = [
  { icon: SlidersHorizontal, title: "Set the beam", text: "Size, material, load" },
  { icon: Play, title: "Run CalculiX", text: "A real 3D FE solve" },
  { icon: Gauge, title: "Read the verdict", text: "Safe or not, and why" },
];

/** First screen: what the app does in three steps, and one-click examples to start from. */
export function EmptyState({ onScenario, disabled }: { onScenario: (s: Scenario) => void; disabled: boolean }) {
  return (
    <div className="mx-auto max-w-3xl py-10">
      <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="text-center text-3xl font-semibold tracking-tight">
        Will this beam hold?
      </motion.h1>
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }} className="mt-2 text-center text-muted-foreground">
        Test a cantilever beam with a real finite element solver.
      </motion.p>

      <ol className="mt-8 grid grid-cols-3 gap-3">
        {STEPS.map((s, i) => (
          <motion.li key={s.title} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.08, type: "spring", stiffness: 260, damping: 22 }}
            className="relative flex flex-col items-center rounded-2xl border border-dashed border-border-strong px-3 py-5 text-center">
            <span className="grid size-10 place-items-center rounded-full bg-brand/10 text-brand"><s.icon className="size-5" /></span>
            <span className="mt-3 text-sm font-semibold">{i + 1}. {s.title}</span>
            <span className="text-xs text-muted-foreground">{s.text}</span>
            {i < 2 && <ArrowRight className="absolute -right-[15px] top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground max-sm:hidden" />}
          </motion.li>
        ))}
      </ol>

      <motion.h2 initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} className="mt-10 text-sm font-semibold">
        Start with an example
      </motion.h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {SCENARIOS.map((s, i) => (
          <motion.div key={s.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 + i * 0.07 }}>
            <SpotlightCard disabled={disabled} onClick={() => onScenario(s)} className="h-full w-full disabled:opacity-50">
              <span className="block text-sm font-semibold">{s.title}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{s.blurb}</span>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-brand">
                Run it <ArrowRight className="size-3 transition-transform group-hover:translate-x-1" />
              </span>
            </SpotlightCard>
          </motion.div>
        ))}
      </div>
      <p className="mt-4 text-center text-xs text-muted-foreground">Or set your own values on the left and press Run.</p>
    </div>
  );
}
