import type { BeamInput, Material } from "@/lib/api";

/** One-click starting points. The first two are the required "two input conditions" demo. */
export interface Scenario { id: string; title: string; blurb: string; patch: Partial<BeamInput> }

export const SCENARIOS: Scenario[] = [
  { id: "steel", title: "Steel beam", blurb: "1 m S355 beam, 1 kN at the tip",
    patch: { name: "Steel, tip load", material: "steel_s355", length_mm: 1000, width_mm: 50, height_mm: 100, load_case: "tip_point", load_value: 1000, support: "clamped" } },
  { id: "alu", title: "Same beam, aluminium", blurb: "Swap the material and compare",
    patch: { name: "Aluminium, tip load", material: "aluminium_6061", length_mm: 1000, width_mm: 50, height_mm: 100, load_case: "tip_point", load_value: 1000, support: "clamped" } },
  { id: "timber", title: "Timber shelf", blurb: "Uniform load on a slim timber board",
    patch: { name: "Timber shelf", material: "timber_c24", length_mm: 1200, width_mm: 100, height_mm: 40, load_case: "uniform", load_value: 0.25, support: "clamped" } },
];

export function applyScenario(base: BeamInput, s: Scenario, materials: Record<string, Material>): BeamInput {
  const next = { ...base, ...s.patch };
  const m = materials[next.material];
  if (m) Object.assign(next, { E_GPa: m.E_GPa, nu: m.nu, rho_kg_m3: m.rho, yield_MPa: m.yield_MPa });
  return next;
}

/** Mirror of app/model.py mesh_divisions, for the live element count. */
export function meshDivisions(d: BeamInput): [number, number, number] | null {
  if (!(d.length_mm && d.width_mm && d.height_mm && d.length_mm > 0 && d.width_mm > 0 && d.height_mm > 0)) return null;
  const perH = { coarse: 2, medium: 4, fine: 6 }[d.mesh];
  const size = d.height_mm / perH;
  let nx = Math.round(d.length_mm / size);
  nx = Math.max(4, Math.min(nx, { coarse: 30, medium: 60, fine: 100 }[d.mesh]));
  let nz = Math.max(1, Math.round(d.width_mm / size));
  nz = Math.min(nz, perH * 3);
  nz = Math.max(nz, d.mesh !== "coarse" ? 2 : 1);
  return [nx, perH, nz];
}

const LABELS: Record<string, string> = {
  length_mm: "Length", width_mm: "Width", height_mm: "Height", E_GPa: "Young's modulus",
  nu: "Poisson's ratio", rho_kg_m3: "Density", yield_MPa: "Yield strength", load_value: "Load",
};

/** Instant client-side checks; the server repeats and extends them (app/model.py). */
export function validate(d: BeamInput): Record<string, string> {
  const e: Record<string, string> = {};
  for (const k of Object.keys(LABELS) as (keyof BeamInput)[]) {
    const v = d[k] as number | null;
    if (v === null || !Number.isFinite(v)) e[k] = "Enter a number";
  }
  for (const k of ["length_mm", "width_mm", "height_mm", "E_GPa", "rho_kg_m3", "yield_MPa"] as const) {
    const v = d[k];
    if (v !== null && Number.isFinite(v) && v <= 0) e[k] = "Must be greater than 0";
  }
  if (d.nu !== null && Number.isFinite(d.nu) && (d.nu < 0 || d.nu >= 0.5)) e.nu = "Between 0 and 0.5";
  if (d.load_value === 0) e.load_value = "Must not be zero";
  return e;
}
export const fieldLabel = (k: string) => LABELS[k] ?? k;
