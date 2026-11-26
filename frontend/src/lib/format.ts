export function fmt(v: number | null | undefined, sig = 4): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e6 || a < 1e-3)) return v.toExponential(2);
  return Number(v.toPrecision(sig)).toLocaleString("en-US", { maximumFractionDigits: 6 });
}

export function pct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  return (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(digits) + " %";
}

export function when(ts: number): string {
  return new Date(ts * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export const LOAD_LABEL = { tip_point: "Tip load", uniform: "Uniform load" } as const;
export const loadUnit = (c: string) => (c === "uniform" ? "N/mm" : "N");
