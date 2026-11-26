import { useEffect, useRef } from "react";

import type { Result, RunStatus } from "@/lib/api";
import { fmt } from "@/lib/format";
import { baseLayout, colorscale, cssVar, curveLayout, Plotly, PLOT_CONFIG } from "@/lib/plotly";

export type Field = "vm" | "sxx" | "umag";

/** Deformed 3D surface from the solver's nodal results. View "static" or a mode index. */
export function Model3D({ result, status, view, field, mult, dark }: {
  result: Result; status: RunStatus; view: string; field: Field; mult: number; dark: boolean;
}) {
  const el = useRef<HTMLDivElement & { _fullLayout?: any }>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  useEffect(() => {
    const node = el.current;
    const P = Plotly();
    if (!node || !P) return;
    const sf = result.surface, L = status.input.length_mm;
    const isStatic = view === "static";
    const src = isStatic ? sf : sf.modes[Number(view)];
    let umax = 0;
    for (let i = 0; i < sf.x.length; i++) umax = Math.max(umax, Math.hypot(src.ux[i], src.uy[i], src.uz[i]));
    const scale = (umax > 0 ? (0.12 * L) / umax : 1) * mult;
    let intensity: number[], title: string, cs, cmid: number | undefined;
    if (isStatic) {
      if (field === "vm") { intensity = sf.vm; title = "von Mises<br>MPa"; cs = colorscale("seq", dark); }
      else if (field === "sxx") { intensity = sf.sxx; title = "σxx<br>MPa"; cs = colorscale("div", dark); cmid = 0; }
      else { intensity = sf.x.map((_, i) => Math.hypot(sf.ux[i], sf.uy[i], sf.uz[i])); title = "|u|<br>mm"; cs = colorscale("seq", dark); }
    } else {
      intensity = sf.x.map((_, i) => Math.hypot(src.ux[i], src.uy[i], src.uz[i]) / (umax || 1));
      title = "relative"; cs = colorscale("seq", dark);
    }
    const pos = (a: number) => [sf.x.map((v, i) => v + a * src.ux[i]), sf.y.map((v, i) => v + a * src.uy[i]), sf.z.map((v, i) => v + a * src.uz[i])];
    const [x, y, z] = pos(scale);
    const unit = isStatic ? (field === "umag" ? " mm" : " MPa") : "";
    const mesh = {
      type: "mesh3d", x: z, y: x, z: y, i: sf.i, j: sf.j, k: sf.k, intensity, colorscale: cs, cmid,
      flatshading: false, lighting: { ambient: 0.75, diffuse: 0.5, specular: 0.05 },
      colorbar: { title: { text: title, side: "top", font: { size: 11 } }, thickness: 8, len: 0.6, outlinewidth: 0, tickfont: { size: 11 }, x: 1, xpad: 0 },
      hovertemplate: `x %{y:.1f} mm<br>value %{intensity:.4g}${unit}<extra></extra>`,
    };
    const { width_mm: b, height_mm: h } = status.input;
    const box: ([number, number, number] | null)[] = [[0, -h / 2, -b / 2], [L, -h / 2, -b / 2], [L, h / 2, -b / 2], [0, h / 2, -b / 2], [0, -h / 2, -b / 2], null,
      [0, -h / 2, b / 2], [L, -h / 2, b / 2], [L, h / 2, b / 2], [0, h / 2, b / 2], [0, -h / 2, b / 2], null,
      [L, -h / 2, -b / 2], [L, -h / 2, b / 2], null, [L, h / 2, -b / 2], [L, h / 2, b / 2]];
    const outline = {
      type: "scatter3d", mode: "lines", hoverinfo: "skip", showlegend: false,
      x: box.map((p) => (p ? p[2] : null)), y: box.map((p) => (p ? p[0] : null)), z: box.map((p) => (p ? p[1] : null)),
      line: { color: cssVar("--muted-foreground"), width: 1.5, dash: "dot" },
    };
    // Still axes: an invisible, never-restyled trace at the corners of the whole swing (both extremes
    // of a mode, or rest -> loaded) makes autorange cover every frame, so the box, grid and tick numbers
    // stay put and only the beam moves. (Fixed axis ranges would do the same, but Plotly then drops
    // wheel zoom while traces are restyled.)
    const amps = isStatic ? [0, scale] : [-scale, 0, scale];
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const comps = [sf.x, sf.y, sf.z], disp = [src.ux, src.uy, src.uz];
    for (const a of amps) for (let c = 0; c < 3; c++) for (let i = 0; i < sf.x.length; i++) {
      const v = comps[c][i] + a * disp[c][i];
      if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v;
    }
    const pad = 0.04 * Math.max(...hi.map((v, c) => v - lo[c]));
    const range = (c: number) => [lo[c] - pad, hi[c] + pad];
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [range(0)[k & 1], range(1)[(k >> 1) & 1], range(2)[(k >> 2) & 1]]);
    const envelope = { type: "scatter3d", mode: "markers", x: corners.map((p) => p[2]), y: corners.map((p) => p[0]), z: corners.map((p) => p[1]),
      marker: { size: 0.1, opacity: 0 }, hoverinfo: "skip", showlegend: false };
    const ax = (t: string) => ({ title: { text: t }, gridcolor: cssVar("--border"), zerolinecolor: cssVar("--border-strong"), color: cssVar("--muted-foreground"), showbackground: false });

    // Tip marker: the one label that travels with the beam (centre of the free end).
    let tip = 0, best = Infinity;
    for (let i = 0; i < sf.x.length; i++) {
      const d = (L - sf.x[i]) * 1e3 + Math.abs(sf.y[i]) + Math.abs(sf.z[i]);
      if (d < best) { best = d; tip = i; }
    }
    const tipText = isStatic ? `tip ${fmt(src.uy[tip], 3)} mm` : "tip";
    const tipAt = (a: number) => ({ x: [sf.z[tip] + a * src.uz[tip]], y: [sf.x[tip] + a * src.ux[tip]], z: [sf.y[tip] + a * src.uy[tip]] });
    const tipTrace = {
      type: "scatter3d", mode: "markers+text", ...tipAt(scale), text: [tipText], textposition: "top center", hoverinfo: "skip", showlegend: false,
      marker: { size: 4, color: cssVar("--foreground") }, textfont: { size: 11, color: cssVar("--foreground"), family: "Plex Mono, monospace" },
    };
    const zoom = 1.15 * Math.max(1, Math.min(2.2, 900 / Math.max(320, node.clientWidth))); // room for the tip label
    const layout = {
      ...baseLayout(), uirevision: status.id,
      // "data" aspect follows the fixed axis ranges, so it no longer changes frame to frame.
      scene: { aspectmode: "data",
        xaxis: ax("z (mm)"), yaxis: ax("x (mm)"), zaxis: ax("y (mm)"), domain: { x: [0, 0.94], y: [0, 1] },
        camera: { eye: { x: 3.2 * zoom, y: 0.75 * zoom, z: 1.35 * zoom }, center: { x: 0, y: 0, z: -0.2 }, up: { x: 0, y: 0, z: 1 } } },
    };
    P.react(node, [mesh, outline, tipTrace, envelope], layout, PLOT_CONFIG);
    let timer: number | undefined;
    // Redrawing every frame cancels Plotly's drag/zoom gestures, so the animation pauses while
    // the user rotates, pans or zooms, and resumes shortly after. uirevision keeps their camera.
    let paused = false;
    let resume: number | undefined;
    const hold = () => { paused = true; clearTimeout(resume); };
    const keepCamera = () => {
      const cam = node._fullLayout?.scene?._scene?.getCamera?.();
      if (cam) P.relayout(node, { "scene.camera": cam }); // recorded as a user edit, so uirevision preserves it
    };
    const release = (ms: number) => () => { clearTimeout(resume); resume = window.setTimeout(() => { keepCamera(); paused = false; }, ms); };
    const onUp = release(500);
    // Plotly ignores wheel zoom while 3D traces are being restyled, so during an animation the
    // wheel is handled here: scale the camera eye toward the centre and commit it with relayout.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      hold();
      const cam = node._fullLayout?.scene?._scene?.getCamera?.();
      if (cam) {
        const f = Math.min(1.5, Math.max(0.67, Math.exp(e.deltaY * 0.0015)));
        const { eye, center } = cam;
        const next = { x: center.x + (eye.x - center.x) * f, y: center.y + (eye.y - center.y) * f, z: center.z + (eye.z - center.z) * f };
        P.relayout(node, { "scene.camera": { ...cam, eye: next } });
      }
      release(700)();
    };
    if (!isStatic && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      let t = 0;
      node.addEventListener("pointerdown", hold, true);
      node.addEventListener("wheel", onWheel, { capture: true, passive: false });
      window.addEventListener("pointerup", onUp);
      timer = window.setInterval(() => {
        if (paused) return;
        t += 0.35;
        const a = scale * Math.sin(t);
        const [ax_, ay, az] = pos(a);
        const tp = tipAt(a);
        P.restyle(node, { x: [az, tp.x], y: [ax_, tp.y], z: [ay, tp.z] }, [0, 2]);
      }, 60);
    }
    return () => {
      if (timer) clearInterval(timer);
      clearTimeout(resume);
      node.removeEventListener("pointerdown", hold, true);
      node.removeEventListener("wheel", onWheel, true);
      window.removeEventListener("pointerup", onUp);
    };
  }, [result, status, view, field, mult, dark]);

  return <div ref={el} className="h-[420px] w-full max-md:h-[320px]" />;
}

/** Line chart helper: draws traces into a div and re-draws on theme change. */
export function LineChart({ traces, dark, height = 300 }: { traces: () => object[]; dark: boolean; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const P = Plotly();
    if (el.current && P) P.react(el.current, traces(), curveLayout(), PLOT_CONFIG);
  });
  void dark;
  return <div ref={el} style={{ height }} className="w-full" />;
}

export function deflectionTraces(result: Result) {
  const fe = result.curve_fe, an = result.curve_analytic;
  const step = Math.max(1, Math.ceil(fe.length / 30));
  const thin = fe.filter((_, i) => i % step === 0 || i === fe.length - 1);
  return () => [
    { x: an.map((p) => p[0]), y: an.map((p) => -p[1]), type: "scatter", mode: "lines", name: "Beam theory",
      line: { width: 2, color: cssVar("--s2") }, hovertemplate: "%{y:.4g} mm<extra>Theory</extra>" },
    { x: thin.map((p) => p[0]), y: thin.map((p) => -p[1]), type: "scatter", mode: "markers", name: "CalculiX",
      marker: { size: 8, color: "rgba(0,0,0,0)", line: { width: 2, color: cssVar("--s1") } }, hovertemplate: "%{y:.4g} mm<extra>CalculiX</extra>" },
  ];
}
