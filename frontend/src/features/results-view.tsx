import { motion } from "framer-motion";
import { Activity, AlertTriangle, ArrowRight, Clock, Download, GitCompareArrows, MoveDown, Pencil, ShieldCheck, Waves, Weight } from "lucide-react";
import { useEffect, useState } from "react";

import AnimatedDropdown from "@/components/ui/animated-dropdown";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { AnimatedSelect } from "@/components/ui/animated-select";
import { Badge, Card, CardHead } from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";
import { InlineSlider } from "@/components/ui/range-slider-inline";
import { SafetyGauge } from "@/components/ui/safety-gauge";
import { AiExplain } from "@/features/ai-explain";
import { deflectionTraces, LineChart, Model3D, type Field } from "@/features/plots";
import { fileUrl, type Result, type RunStatus } from "@/lib/api";
import { fmt, LOAD_LABEL, loadUnit, pct } from "@/lib/format";
import { cn } from "@/lib/utils";

const rise = { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 } };
const TONE = { ok: "good", marginal: "warn", yield: "critical" } as const;
const VERDICT = {
  ok: { title: "Safe", line: "The beam carries this load well below its yield strength." },
  marginal: { title: "Low safety margin", line: "The beam holds, but stress is close to yield. Consider a stiffer section." },
  yield: { title: "The beam would fail", line: "Stress exceeds the yield strength: the beam would bend permanently." },
};

/** Small "matches theory" chip: the FE value's twin from the closed-form solution. */
function TheoryChip({ fe, theory }: { fe: number; theory: number | null | undefined }) {
  if (!theory) return <span className="text-xs text-muted-foreground">no formula to compare</span>;
  const d = (fe / theory - 1) * 100;
  const ok = Math.abs(d) <= 5;
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground" title={`Theory: ${fmt(theory)}`}>
      <Badge tone={ok ? "good" : "warn"}>{ok ? "✓ theory" : "≠ theory"} {pct(d, 1)}</Badge>
    </span>
  );
}

function Kpi({ icon, label, value, unit, sub, tip, delay, accent }: {
  icon: React.ReactNode; label: string; value: number; unit: string; sub: React.ReactNode; tip: string; delay: number; accent?: boolean;
}) {
  return (
    <motion.div {...rise} transition={{ delay, type: "spring", stiffness: 260, damping: 24 }}
      whileHover={{ y: -2 }} className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {icon}{label}<InfoTip>{tip}</InfoTip>
      </div>
      <div className={cn("mt-2 flex items-baseline gap-1 text-[28px] font-semibold leading-8 tracking-tight", accent && "text-brand")}>
        <AnimatedNumber value={value} />
        <small className="text-sm font-normal text-muted-foreground">{unit}</small>
      </div>
      <div className="mt-2">{sub}</div>
    </motion.div>
  );
}

export function ResultsView({ status, result, dark, aiEnabled = false, onVerify, onEdit, onComparePrevious }: {
  status: RunStatus; result: Result; dark: boolean; aiEnabled?: boolean; onVerify: () => void; onEdit: () => void; onComparePrevious?: () => void;
}) {
  const s = result.summary, inp = status.input;
  const [view, setView] = useState("static");
  const [field, setField] = useState<Field>("vm");
  const [mult, setMult] = useState(1);
  useEffect(() => { setView("static"); setMult(1); }, [status.id]);

  const graded = result.checks.filter((c) => c.status !== "info");
  const passed = graded.filter((c) => c.status === "pass").length;
  const v = VERDICT[s.verdict];
  const util = s.sigma_root_MPa / inp.yield_MPa;
  const f1 = result.modes[0];

  return (
    <motion.div key={status.id} initial="initial" animate="animate" className="space-y-4">
      {/* Title row */}
      <motion.div {...rise} className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{status.name}</h1>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Badge>{LOAD_LABEL[inp.load_case]} {fmt(inp.load_value)} {loadUnit(inp.load_case)}</Badge>
            <Badge>{fmt(inp.length_mm)} × {fmt(inp.width_mm)} × {fmt(inp.height_mm)} mm</Badge>
            <Badge><Clock className="size-3" />{result.solver.elapsed_s.toFixed(1)} s · {result.solver.elements} elements</Badge>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onComparePrevious && (
            <button type="button" onClick={onComparePrevious}
              className="inline-flex h-10 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-accent">
              <GitCompareArrows className="size-3.5" />Compare with previous
            </button>
          )}
          <button type="button" onClick={onEdit}
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-accent">
            <Pencil className="size-3.5" />Change inputs
          </button>
          <AnimatedDropdown
            text="Files"
            items={[
              { name: "beam.inp", link: fileUrl(status.id, "beam.inp") },
              { name: "beam.dat", link: fileUrl(status.id, "beam.dat") },
              { name: "beam.frd", link: fileUrl(status.id, "beam.frd") },
              { name: "ccx.log", link: fileUrl(status.id, "ccx.log") },
              { name: "input.json", link: fileUrl(status.id, "input.json") },
            ]}
          />
        </div>
      </motion.div>

      {result.warnings.map((w) => (
        <motion.div {...rise} key={w} className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" />{w}
        </motion.div>
      ))}

      {/* Verdict: the answer first, in one sentence */}
      <motion.div {...rise} transition={{ delay: 0.05 }}>
        <Card className="flex flex-wrap items-center gap-6 p-5">
          <SafetyGauge utilisation={util} safety={s.safety_factor} tone={TONE[s.verdict]} />
          <div className="min-w-[240px] flex-1">
            <div className={cn("text-xl font-semibold", { ok: "text-good", marginal: "text-warn", yield: "text-critical" }[s.verdict])}>{v.title}</div>
            <p className="mt-1 text-sm text-muted-foreground">{v.line}</p>
            <p className="mt-3 text-sm">
              Stress uses <b className="tabular-nums">{Math.round(util * 100)} %</b> of the material's strength.
              The free end drops <b className="tabular-nums">{fmt(s.tip_deflection_mm, 3)} mm</b>.
            </p>
            <button type="button" onClick={onVerify}
              className="group mt-3 inline-flex items-center gap-1.5 rounded-full bg-good/10 px-3 py-1 text-xs font-medium text-good hover:bg-good/15">
              <ShieldCheck className="size-3.5" />
              {passed} of {graded.length} checks agree with beam theory
              <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>
        </Card>
      </motion.div>

      {/* Key numbers */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi delay={0.08} accent icon={<MoveDown className="size-3.5" />} label="Tip deflection" value={s.tip_deflection_mm} unit="mm"
          tip="How far the free end moves down under the load." sub={<TheoryChip fe={s.tip_deflection_mm} theory={s.tip_deflection_analytic_mm} />} />
        <Kpi delay={0.12} icon={<Activity className="size-3.5" />} label="Max bending stress" value={s.sigma_root_MPa} unit="MPa"
          tip="The highest stretching/compression stress, at the top and bottom of the clamped end." sub={<TheoryChip fe={s.sigma_root_MPa} theory={s.sigma_root_analytic_MPa} />} />
        <Kpi delay={0.16} icon={<Waves className="size-3.5" />} label="Lowest vibration" value={s.f1_hz} unit="Hz"
          tip="The beam's first natural frequency: how fast it would wobble if tapped. Keep it away from machine or footstep frequencies."
          sub={f1 ? <TheoryChip fe={f1.frequency_hz} theory={f1.analytic_hz} /> : null} />
        <Kpi delay={0.2} icon={<Weight className="size-3.5" />} label="Mass" value={s.mass_kg} unit="kg"
          tip="Beam mass from its volume and the material density." sub={<span className="text-xs text-muted-foreground">{fmt(inp.rho_kg_m3)} kg/m³</span>} />
      </div>

      {/* Plain-language explanation (optional, needs an API key) */}
      <motion.div {...rise} transition={{ delay: 0.21 }}>
        <AiExplain runId={status.id} enabled={aiEnabled} />
      </motion.div>

      {/* 3D model */}
      <motion.div {...rise} transition={{ delay: 0.22 }}>
        <Card>
          <CardHead title={<>3D result<InfoTip>Deformation is exaggerated so it is visible. Drag to rotate, scroll to zoom, shift-drag to pan. A mode animation pauses while you move the view.</InfoTip></>}>
            <div className="flex flex-wrap items-center gap-2">
              <AnimatedSelect size="sm" className="w-56" label="Show" value={view} onChange={setView}
                options={[{ value: "static", label: "Bending under load" },
                  ...result.surface.modes.map((m, i) => ({ value: String(i), label: `Vibration mode ${m.mode} · ${fmt(m.frequency_hz)} Hz`, hint: m.kind }))]} />
              {view === "static" && (
                <AnimatedSelect<Field> size="sm" className="w-44" label="Colour by" value={field} onChange={setField}
                  options={[{ value: "vm", label: "Stress (von Mises)" }, { value: "sxx", label: "Tension / compression" }, { value: "umag", label: "Displacement" }]} />
              )}
              <div className="w-48">
                <InlineSlider label="Exaggerate" value={mult} min={0.25} max={2.5} step={0.25} onValueChange={setMult} format={(x) => `${x}×`} showTicks={false}
                  className="h-8 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring" />
              </div>
            </div>
          </CardHead>
          <Model3D result={result} status={status} view={view} field={field} mult={mult} dark={dark} />
        </Card>
      </motion.div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <motion.div {...rise} transition={{ delay: 0.26 }}>
          <Card className="h-full">
            <CardHead title="Deflection along the beam">
              <span className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full border-2 border-s1" />CalculiX</span>
                <span className="flex items-center gap-1.5"><i className="h-0.5 w-4 rounded bg-s2" />Beam theory</span>
              </span>
            </CardHead>
            <div className="px-2 pb-2"><LineChart traces={deflectionTraces(result)} dark={dark} /></div>
          </Card>
        </motion.div>
        <motion.div {...rise} transition={{ delay: 0.3 }}>
          <Card className="h-full">
            <CardHead title={<>Vibration modes<InfoTip>Natural frequencies from the solver. Click one to watch the beam vibrate in the 3D view.</InfoTip></>} />
            <ul className="space-y-1 p-3">
              {result.modes.map((m, i) => {
                const idx = result.surface.modes.findIndex((x) => x.mode === m.mode);
                const on = view === String(idx);
                return (
                  <motion.li key={m.mode} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.32 + i * 0.05 }}>
                    <button type="button" aria-pressed={on} disabled={idx < 0} onClick={() => setView(on ? "static" : String(idx))}
                      className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
                        on ? "bg-brand/10 ring-1 ring-brand/30" : "hover:bg-accent")}>
                      <span className={cn("grid size-7 place-items-center rounded-full font-mono text-xs", on ? "bg-brand text-primary-foreground" : "bg-muted")}>{m.mode}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium tabular-nums">{fmt(m.frequency_hz)} Hz</span>
                        <span className="block truncate text-xs text-muted-foreground">{m.kind}</span>
                      </span>
                      {m.analytic_hz ? <Badge tone={Math.abs(m.diff_pct ?? 0) <= 5 ? "good" : "warn"}>{pct(m.diff_pct, 1)}</Badge> : null}
                    </button>
                  </motion.li>
                );
              })}
            </ul>
          </Card>
        </motion.div>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Download className="size-3" />Every number above is read from the CalculiX result files (Files menu).</p>
    </motion.div>
  );
}
