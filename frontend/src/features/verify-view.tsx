import { motion } from "framer-motion";
import { CheckCircle2, Info, XCircle } from "lucide-react";

import { Badge, Card } from "@/components/ui/card";
import { Collapsible } from "@/components/ui/collapsible";
import { InfoTip } from "@/components/ui/info-tip";
import type { Result } from "@/lib/api";
import { fmt, pct } from "@/lib/format";

/** Ring that fills to passed/total, then the count pops in. */
function PassRing({ passed, total }: { passed: number; total: number }) {
  const r = 34, c = 2 * Math.PI * r;
  const all = passed === total;
  return (
    <div className="relative size-24 shrink-0">
      <svg viewBox="0 0 80 80" className="size-full -rotate-90">
        <circle cx="40" cy="40" r={r} stroke="var(--muted)" strokeWidth="7" fill="none" />
        <motion.circle cx="40" cy="40" r={r} stroke={all ? "var(--good)" : "var(--warn)"} strokeWidth="7" fill="none" strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - passed / Math.max(1, total)) }}
          transition={{ type: "spring", stiffness: 50, damping: 14 }} />
      </svg>
      <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.35, type: "spring", stiffness: 400, damping: 18 }}
        className="absolute inset-0 grid place-items-center text-center">
        <span className="text-xl font-semibold leading-none tabular-nums">{passed}/{total}</span>
      </motion.div>
    </div>
  );
}

const STATUS = {
  pass: { icon: CheckCircle2, tone: "good", text: "Pass" },
  deviates: { icon: XCircle, tone: "warn", text: "Off" },
  info: { icon: Info, tone: "neutral", text: "Reference" },
} as const;

export function VerifyView({ result }: { result: Result }) {
  const graded = result.checks.filter((c) => c.status !== "info");
  const passed = graded.filter((c) => c.status === "pass").length;
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-5 p-5">
        <PassRing passed={passed} total={graded.length} />
        <div className="min-w-[220px] flex-1">
          <h2 className="text-lg font-semibold">{passed === graded.length ? "The simulation agrees with hand calculations" : "Some results differ from theory"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Each CalculiX number is checked against a textbook beam formula.</p>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">Quantity</th>
                <th className="px-4 py-2.5 text-right font-medium">CalculiX</th>
                <th className="px-4 py-2.5 text-right font-medium">Formula</th>
                <th className="px-4 py-2.5 text-right font-medium">Difference</th>
                <th className="px-4 py-2.5 font-medium">Result</th>
              </tr>
            </thead>
            <tbody>
              {result.checks.map((c, i) => {
                const S = STATUS[c.status];
                return (
                  <motion.tr key={c.quantity} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i }}
                    className="border-b border-border last:border-0 hover:bg-accent/40">
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5">{c.quantity}
                        <InfoTip side="bottom"><b>Method:</b> {c.method}{c.note ? <><br /><br />{c.note}</> : null}</InfoTip>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{fmt(c.fe, 5)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">{fmt(c.analytic, 5)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{pct(c.diff_pct, 2)}</td>
                    <td className="px-4 py-3">
                      <motion.span initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={{ delay: 0.1 + 0.05 * i, type: "spring", stiffness: 500, damping: 15 }} className="inline-block">
                        <Badge tone={S.tone}><S.icon className="size-3" />{S.text}{c.tolerance_pct !== null ? ` ±${c.tolerance_pct}%` : ""}</Badge>
                      </motion.span>
                    </td>
                  </motion.tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="px-5 py-2">
        <Collapsible title="Assumptions and limits">
          <ul className="list-disc space-y-1.5 pl-9 text-sm text-muted-foreground">
            <li>Linear elastic material, small deflections.</li>
            <li>Left end fully fixed (clamped).</li>
            <li>Tip load spread over the end face; uniform load as pressure on the top face.</li>
            <li>Mesh of 20-node quadratic bricks (C3D20R) generated by this app.</li>
            <li>Root stress read one beam height from the clamp and projected to x = 0. The raw corner peak
              ({fmt(result.summary.von_mises_peak_MPa, 4)} MPa) is a singularity and is not used.</li>
            <li>Frequencies are for the unloaded beam. Beam theory overestimates higher modes of short beams.</li>
          </ul>
        </Collapsible>
      </Card>
    </div>
  );
}
