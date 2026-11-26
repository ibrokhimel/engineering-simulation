/* Plotly is loaded from /static/vendor/plotly.min.js (works offline, no 3 MB npm bundle). */

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window { Plotly: any }
}
export const Plotly = () => window.Plotly;

export const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const MONO = "Plex Mono, ui-monospace, monospace";

export function baseLayout() {
  return {
    paper_bgcolor: "rgba(0,0,0,0)",
    plot_bgcolor: "rgba(0,0,0,0)",
    font: { family: MONO, size: 11, color: cssVar("--muted-foreground") },
    hoverlabel: { bgcolor: cssVar("--card"), bordercolor: cssVar("--border-strong"), font: { family: MONO, size: 12, color: cssVar("--foreground") } },
    margin: { l: 0, r: 0, t: 0, b: 0 },
  };
}

export function curveLayout(xTitle = "Position along the beam (mm)", yTitle = "Deflection (mm)") {
  const ax = (t: string) => ({
    title: { text: t, standoff: 8, font: { size: 11 } },
    gridcolor: cssVar("--border"),
    zerolinecolor: cssVar("--border-strong"),
    linecolor: cssVar("--border-strong"),
    color: cssVar("--muted-foreground"),
  });
  return { ...baseLayout(), uirevision: "keep", margin: { l: 60, r: 8, t: 8, b: 44 }, showlegend: false, hovermode: "x unified", xaxis: ax(xTitle), yaxis: ax(yTitle) };
}

export function colorscale(kind: "seq" | "div", dark: boolean) {
  if (kind === "div") return [[0, cssVar("--s2")], [0.5, dark ? "#2e2e30" : "#ececec"], [1, cssVar("--s1")]];
  const ramp = ["#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"];
  const r = dark ? [...ramp].reverse() : ramp;
  return r.map((c, i) => [i / (r.length - 1), c]);
}

export const PLOT_CONFIG = { displaylogo: false, responsive: true, modeBarButtonsToRemove: ["toImage", "lasso2d", "select2d"] };
