/* Typed client for the FastAPI backend (app/main.py). Shapes mirror app/service.py. */

export type LoadCase = "tip_point" | "uniform";
export type Mesh = "coarse" | "medium" | "fine";
export type Support = "clamped" | "none";

export interface BeamInput {
  name: string;
  length_mm: number | null;
  width_mm: number | null;
  height_mm: number | null;
  material: string;
  E_GPa: number | null;
  nu: number | null;
  rho_kg_m3: number | null;
  yield_MPa: number | null;
  load_case: LoadCase;
  load_value: number | null;
  mesh: Mesh;
  support: Support;
}
export type NumKey = "length_mm" | "width_mm" | "height_mm" | "E_GPa" | "nu" | "rho_kg_m3" | "yield_MPa" | "load_value";

export interface Material { label: string; E_GPa: number; nu: number; rho: number; yield_MPa: number }

export interface Summary {
  tip_deflection_mm: number;
  tip_deflection_analytic_mm: number;
  sigma_root_MPa: number;
  sigma_root_analytic_MPa: number;
  von_mises_peak_MPa: number;
  safety_factor: number;
  f1_hz: number;
  f1_kind: string;
  f_vertical_hz: number | null;
  deflection_ratio: number;
  mass_kg: number;
  verdict: "ok" | "marginal" | "yield";
}

export type RunState = "running" | "done" | "failed" | "cancelled";
export interface RunStatus {
  id: string;
  name: string;
  created: number;
  stage: string;
  state: RunState;
  message: string;
  input: BeamInput & { load_value: number; length_mm: number; width_mm: number; height_mm: number; yield_MPa: number; E_GPa: number };
  warnings?: string[];
  summary?: Summary;
  error_kind?: "solver_error" | "invalid_results" | "solver_missing" | "internal";
  log_tail?: string;
}

export interface Check {
  quantity: string;
  fe: number;
  analytic: number;
  method: string;
  diff_pct: number;
  tolerance_pct: number | null;
  status: "pass" | "deviates" | "info";
  note?: string;
}
export interface Mode { mode: number; frequency_hz: number; kind: string; analytic_hz: number | null; diff_pct: number | null }
export interface SurfaceMode { mode: number; frequency_hz: number; kind: string; ux: number[]; uy: number[]; uz: number[] }
export interface Result {
  summary: Summary;
  checks: Check[];
  modes: Mode[];
  curve_fe: [number, number][];
  curve_analytic: [number, number][];
  surface: {
    x: number[]; y: number[]; z: number[];
    ux: number[]; uy: number[]; uz: number[];
    vm: number[]; sxx: number[];
    i: number[]; j: number[]; k: number[];
    modes: SurfaceMode[];
  };
  warnings: string[];
  solver: { elapsed_s: number; elements: number; nodes: number; element_type: string };
}

export interface FieldError { field: string | null; message: string }
export interface Health { solver_found: boolean; version?: string; message?: string; ai?: boolean }

export interface ApiResponse<T> { ok: boolean; status: number; body: T | null }

export async function api<T>(path: string, opts: RequestInit = {}): Promise<ApiResponse<T>> {
  try {
    const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
    let body: T | null = null;
    try { body = (await res.json()) as T; } catch { /* empty body */ }
    return { ok: res.ok, status: res.status, body };
  } catch {
    // Network failure: backend is down or unreachable.
    return { ok: false, status: 0, body: null };
  }
}

export const fileUrl = (id: string, name: string) => `/api/runs/${id}/files/${name}`;
