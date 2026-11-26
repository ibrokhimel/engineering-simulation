import { AnimatePresence, motion } from "framer-motion";
import { ArrowDownToLine, Boxes, Grid2x2, Grid3x3, LayoutGrid, Play, RotateCcw, Rows3, Square } from "lucide-react";

import { AnimatedSelect } from "@/components/ui/animated-select";
import { Collapsible } from "@/components/ui/collapsible";
import { InfoTip } from "@/components/ui/info-tip";
import { NumberField } from "@/components/ui/number-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ShimmerButton } from "@/components/ui/shimmer-button";
import { SliderField } from "@/components/ui/slider-field";
import { BeamSchematic } from "@/features/beam-schematic";
import type { BeamInput, Material, NumKey } from "@/lib/api";
import { meshDivisions } from "@/lib/scenarios";

interface Props {
  form: BeamInput;
  materials: Record<string, Material>;
  errors: Record<string, string>;
  running: boolean;
  onChange: (patch: Partial<BeamInput>) => void;
  onRun: () => void;
  onCancel: () => void;
  onReset: () => void;
}

const Section = ({ n, title, children, tip }: { n: number; title: string; children: React.ReactNode; tip?: React.ReactNode }) => (
  <section className="mt-6 first:mt-0">
    <h2 className="mb-2.5 flex items-center gap-2 text-[13px] font-semibold">
      <span className="grid size-5 place-items-center rounded-full bg-brand/12 font-mono text-[11px] text-brand">{n}</span>
      {title}
      {tip}
    </h2>
    <div className="space-y-2">{children}</div>
  </section>
);

export function SetupPanel({ form, materials, errors, running, onChange, onRun, onCancel, onReset }: Props) {
  const uniform = form.load_case === "uniform";
  const div = meshDivisions(form);
  const set = (k: NumKey) => (v: number | null) => onChange({ [k]: v } as Partial<BeamInput>);
  const custom = !materials[form.material];
  const matOptions = [
    ...Object.entries(materials).map(([k, m]) => ({ value: k, label: m.label.replace(" (isotropic approx.)", ""), hint: `E ${m.E_GPa} GPa · yield ${m.yield_MPa} MPa` })),
    { value: "custom", label: "Custom material", hint: "enter your own values" },
  ];
  const propErrors = ["E_GPa", "nu", "rho_kg_m3", "yield_MPa"].some((k) => errors[k]);

  return (
    <form
      className="flex h-full flex-col"
      noValidate
      onSubmit={(e) => { e.preventDefault(); onRun(); }}
    >
      <div className="flex-1 overflow-y-auto px-5 pb-6 pt-5 [scrollbar-width:thin]">
        <div className="mb-4 rounded-xl bg-muted/60 px-2 pt-2">
          <BeamSchematic d={form} />
        </div>

        <Section n={1} title="Beam size">
          <SliderField id="length_mm" label="Length" unit="mm" value={form.length_mm} onChange={set("length_mm")} min={200} max={2000} step={200} error={errors.length_mm} />
          <SliderField id="width_mm" label="Width" unit="mm" value={form.width_mm} onChange={set("width_mm")} min={10} max={100} step={10} error={errors.width_mm} />
          <SliderField id="height_mm" label="Height" unit="mm" value={form.height_mm} onChange={set("height_mm")} min={20} max={200} step={20} error={errors.height_mm} />
        </Section>

        <Section n={2} title="Material">
          <AnimatedSelect
            id="material"
            label="Material"
            value={custom ? "custom" : form.material}
            options={matOptions}
            onChange={(v) => {
              const m = materials[v];
              onChange(m ? { material: v, E_GPa: m.E_GPa, nu: m.nu, rho_kg_m3: m.rho, yield_MPa: m.yield_MPa } : { material: "custom" });
            }}
          />
          <Collapsible key={String(custom || propErrors)} defaultOpen={custom || propErrors}
            title={<span className="text-xs font-medium text-muted-foreground">Material properties</span>}>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
              {([
                ["E_GPa", "Stiffness E", "GPa", "Young's modulus: how much the material resists stretching. Higher = less deflection."],
                ["yield_MPa", "Yield strength", "MPa", "Stress at which the material starts to deform permanently. Used for the safety factor."],
                ["rho_kg_m3", "Density", "kg/m³", "Mass per volume. Affects the natural frequencies and the mass."],
                ["nu", "Poisson's ratio", "–", "How much the material narrows when stretched. 0.3 for most metals."],
              ] as const).map(([k, label, unit, tip]) => (
                <NumberField key={k} id={k} label={label} unit={unit} value={form[k]} error={errors[k]}
                  tip={<InfoTip>{tip}</InfoTip>}
                  onChange={(v) => {
                    const m = materials[form.material];
                    const presetVal = m ? (k === "rho_kg_m3" ? m.rho : m[k]) : null;
                    onChange({ [k]: v, ...(m && v !== presetVal ? { material: "custom" } : {}) } as Partial<BeamInput>);
                  }} />
              ))}
            </div>
          </Collapsible>
        </Section>

        <Section n={3} title="Load">
          <SegmentedControl
            label="Load case"
            value={form.load_case}
            onChange={(v) => onChange({ load_case: v, load_value: v === "uniform" ? 1 : 1000 })}
            options={[
              { value: "tip_point", label: "Tip load", icon: <ArrowDownToLine className="size-3.5" />, hint: "A single force at the free end" },
              { value: "uniform", label: "Spread load", icon: <Rows3 className="size-3.5" />, hint: "Force spread evenly along the length" },
            ]}
          />
          <SliderField
            key={form.load_case}
            id="load_value"
            label={uniform ? "Load per mm" : "Force"}
            unit={uniform ? "N/mm" : "N"}
            value={form.load_value}
            onChange={set("load_value")}
            min={uniform ? 0.25 : 250}
            max={uniform ? 2.5 : 2500}
            step={uniform ? 0.25 : 250}
            error={errors.load_value}
          />
        </Section>

        <Section n={4} title="Accuracy"
          tip={<InfoTip>The beam is split into small 3D blocks (finite elements). More blocks = more accurate but slower. Medium is accurate to well under 1 % here.</InfoTip>}>
          <SegmentedControl
            label="Mesh density"
            value={form.mesh}
            onChange={(v) => onChange({ mesh: v })}
            options={[
              { value: "coarse", label: "Fast", icon: <Grid2x2 className="size-3.5" />, hint: "Coarse mesh" },
              { value: "medium", label: "Balanced", icon: <Grid3x3 className="size-3.5" />, hint: "Medium mesh" },
              { value: "fine", label: "Precise", icon: <LayoutGrid className="size-3.5" />, hint: "Fine mesh" },
            ]}
          />
          <AnimatePresence mode="wait">
            {div && (
              <motion.p key={div.join()} initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Boxes className="size-3.5" />
                <span className="font-mono">{(div[0] * div[1] * div[2]).toLocaleString()}</span> elements
              </motion.p>
            )}
          </AnimatePresence>
        </Section>

        <Collapsible className="mt-5 border-t border-border pt-2" title={<span className="text-xs font-medium text-muted-foreground">More options</span>}>
          <div className="space-y-2.5">
            <label className="block">
              <span className="mb-1 block text-xs text-muted-foreground">Run name</span>
              <input value={form.name} maxLength={60} onChange={(e) => onChange({ name: e.target.value })}
                className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus:border-ring focus:ring-3 focus:ring-ring/15" />
            </label>
            <div>
              <span className="mb-1 block text-xs text-muted-foreground">Support at the left end</span>
              <AnimatedSelect size="sm" label="Support" value={form.support} onChange={(v) => onChange({ support: v })}
                options={[
                  { value: "clamped", label: "Clamped (fixed to a wall)", icon: <Square className="size-3.5" /> },
                  { value: "none", label: "None: unsupported, will fail", hint: "demonstrates error handling" },
                ]} />
            </div>
          </div>
        </Collapsible>
      </div>

      <div className="flex items-center gap-2 border-t border-border bg-sidebar px-5 py-4">
        <ShimmerButton type="submit" busy={running} disabled={running} busyLabel="Solving…" icon={<Play className="size-4 fill-current" />} className="flex-1">
          Run analysis
          <kbd className="ml-1 rounded bg-black/10 px-1.5 py-px font-mono text-[10px] font-normal opacity-75 max-sm:hidden">Ctrl ↵</kbd>
        </ShimmerButton>
        <AnimatePresence initial={false}>
          {running ? (
            <motion.button key="cancel" type="button" onClick={onCancel} initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} exit={{ opacity: 0, width: 0 }}
              className="h-11 overflow-hidden whitespace-nowrap rounded-xl border border-input px-4 text-sm font-medium hover:bg-accent">
              Cancel
            </motion.button>
          ) : (
            <motion.button key="reset" type="button" onClick={onReset} title="Restore default inputs" aria-label="Restore default inputs"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} whileTap={{ rotate: -180 }}
              className="grid size-11 place-items-center rounded-xl border border-input text-muted-foreground hover:bg-accent hover:text-foreground">
              <RotateCcw className="size-4" />
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </form>
  );
}
