/* Beam FEA Studio — front-end. Talks to the FastAPI backend, which drives CalculiX. */
"use strict";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const NUM_FIELDS = ["length_mm", "width_mm", "height_mm", "E_GPa", "nu", "rho_kg_m3", "yield_MPa", "load_value"];
const MAT_FIELDS = ["E_GPa", "nu", "rho_kg_m3", "yield_MPa"];
const STAGES = ["meshing", "writing_input", "solving", "parsing"];
const KIND_LABEL = { tip_point: "Tip load", uniform: "Uniform load" };

const state = {
  materials: {}, defaults: null, runId: null, result: null, status: null,
  pollTimer: null, history: [], selected: [], colorSlot: {}, anim: null,
};

/* ------------------------------------------------------------------ helpers */
function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
function isDark() {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
}
function icon(name) { return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`; }
function fmt(v, sig = 4) {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e6 || a < 1e-3)) return v.toExponential(2);
  return Number(v.toPrecision(sig)).toLocaleString("en-US", { maximumFractionDigits: 6 });
}
function pct(v, digits = 2) {
  if (v === null || v === undefined || Number.isNaN(v)) return "–";
  return (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(digits) + " %";
}
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  let body = null;
  try { body = await res.json(); } catch { /* empty body */ }
  return { ok: res.ok, status: res.status, body };
}
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 2600);
}
function timeAgo(ts) {
  const d = new Date(ts * 1000);
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

/* ------------------------------------------------------------------ form */
function readForm() {
  const f = $("#form");
  const data = {
    name: f.name.value.trim() || "Run",
    material: f.material.value,
    load_case: f.load_case.value,
    mesh: f.mesh.value,
    support: f.support.value,
  };
  for (const k of NUM_FIELDS) data[k] = f[k].value === "" ? null : Number(f[k].value);
  return data;
}

function fillForm(v) {
  const f = $("#form");
  f.name.value = v.name;
  for (const k of NUM_FIELDS) f[k].value = v[k];
  f.material.value = state.materials[v.material] ? v.material : "custom";
  $$(`input[name=load_case]`).forEach(r => (r.checked = r.value === v.load_case));
  $$(`input[name=mesh]`).forEach(r => (r.checked = r.value === v.mesh));
  f.support.value = v.support || "clamped";
  onFormChange();
}

function clearErrors() {
  $$(".field.invalid").forEach(el => { el.classList.remove("invalid"); el.querySelector(".err")?.remove(); });
  $("#form-errors").hidden = true;
}

function showErrors(errors) {
  clearErrors();
  const general = [];
  for (const e of errors) {
    const input = e.field && $("#" + e.field);
    if (input) {
      const field = input.closest(".field");
      if (!field.classList.contains("invalid")) {
        field.classList.add("invalid");
        const p = document.createElement("span"); p.className = "err"; p.textContent = e.message;
        field.appendChild(p);
      }
    } else general.push(e.message);
  }
  const box = $("#form-errors");
  const all = errors.map(e => e.message);
  box.innerHTML = `<strong>Fix ${all.length > 1 ? "these inputs" : "this input"} before running:</strong><ul>${(general.length ? general : all).map(m => `<li>${esc(m)}</li>`).join("")}</ul>`;
  box.hidden = false;
  const first = $(".field.invalid input");
  if (first) first.focus();
}

/* Quick client-side checks for instant feedback; the server repeats and extends them. */
function clientValidate(d) {
  const errs = [];
  const labels = { length_mm: "Length", width_mm: "Width", height_mm: "Height", E_GPa: "Young's modulus",
    nu: "Poisson's ratio", rho_kg_m3: "Density", yield_MPa: "Yield strength", load_value: "Load" };
  for (const k of NUM_FIELDS) {
    if (d[k] === null || !Number.isFinite(d[k])) errs.push({ field: k, message: `${labels[k]}: enter a number` });
  }
  for (const k of ["length_mm", "width_mm", "height_mm", "E_GPa", "rho_kg_m3", "yield_MPa"]) {
    if (Number.isFinite(d[k]) && d[k] <= 0) errs.push({ field: k, message: `${labels[k]}: must be greater than 0` });
  }
  if (Number.isFinite(d.nu) && (d.nu < 0 || d.nu >= 0.5)) errs.push({ field: "nu", message: "Poisson's ratio: must be between 0 and 0.5 (exclusive)" });
  if (d.load_value === 0) errs.push({ field: "load_value", message: "Load: must be non-zero" });
  return errs;
}

function meshDivisions(d) {
  const perH = { coarse: 2, medium: 4, fine: 6 }[d.mesh];
  const size = d.height_mm / perH;
  let nx = Math.round(d.length_mm / size);
  nx = Math.max(4, Math.min(nx, { coarse: 30, medium: 60, fine: 100 }[d.mesh]));
  let nz = Math.max(1, Math.round(d.width_mm / size));
  nz = Math.min(nz, perH * 3);
  nz = Math.max(nz, d.mesh !== "coarse" ? 2 : 1);
  return [nx, perH, nz];
}

function onFormChange() {
  const d = readForm();
  const uniform = d.load_case === "uniform";
  $("#load-label").textContent = uniform ? "Distributed load w, downward" : "Tip load P, downward";
  $("#load-unit").textContent = uniform ? "N/mm" : "N";
  if (NUM_FIELDS.slice(0, 3).every(k => d[k] > 0)) {
    const [nx, ny, nz] = meshDivisions(d);
    $("#mesh-hint").textContent = `${nx} × ${ny} × ${nz} = ${nx * ny * nz} C3D20R elements`;
  }
  drawSchematic(d);
}

function drawSchematic(d) {
  const svg = $("#schematic");
  const L = d.length_mm > 0 ? d.length_mm : 1, h = d.height_mm > 0 ? d.height_mm : 1;
  const x0 = 34, bw = 222, cy = 66;
  const bh = Math.max(6, Math.min(56, bw * h / L));
  const top = cy - bh / 2;
  // Drawn like a drafting sheet: ink for the beam and load, muted for dimensions.
  const stroke = css("--muted"), load = css("--text"), fill = css("--text-2");
  let arrows = "";
  const arrow = (x, len) => `<line x1="${x}" y1="${top - len - 4}" x2="${x}" y2="${top - 4}" stroke="${load}" stroke-width="2"/>
      <path d="M${x - 4} ${top - 9} L${x} ${top - 3} L${x + 4} ${top - 9}" fill="none" stroke="${load}" stroke-width="2"/>`;
  if (d.load_case === "uniform") {
    for (let i = 0; i <= 8; i++) arrows += arrow(x0 + 6 + i * (bw - 12) / 8, 16);
    arrows += `<line x1="${x0 + 6}" y1="${top - 20}" x2="${x0 + bw - 6}" y2="${top - 20}" stroke="${load}" stroke-width="2"/>`;
  } else arrows = arrow(x0 + bw - 3, 26);
  const supported = d.support !== "none";
  let hatch = "";
  if (supported) for (let y = 14; y < 116; y += 8) hatch += `<line x1="${x0 - 12}" y1="${y + 8}" x2="${x0}" y2="${y}" stroke="${stroke}" stroke-width="1"/>`;
  const mono = `font-family="Plex Mono, ui-monospace, monospace" font-size="11"`;
  const dimY = cy + bh / 2 + 16;
  svg.innerHTML = `
    ${supported ? `<line x1="${x0}" y1="12" x2="${x0}" y2="118" stroke="${fill}" stroke-width="1.5"/>${hatch}` :
      `<text x="${x0 - 28}" y="${cy + 4}" ${mono} fill="${css("--critical")}">free</text>`}
    <rect x="${x0}" y="${top}" width="${bw}" height="${bh}" rx="1" fill="${fill}" fill-opacity=".08" stroke="${fill}" stroke-width="1.5"/>
    ${arrows}
    <line x1="${x0}" y1="${dimY - 4}" x2="${x0}" y2="${dimY + 4}" stroke="${stroke}" stroke-width="1"/>
    <line x1="${x0 + bw}" y1="${dimY - 4}" x2="${x0 + bw}" y2="${dimY + 4}" stroke="${stroke}" stroke-width="1"/>
    <line x1="${x0}" y1="${dimY}" x2="${x0 + bw}" y2="${dimY}" stroke="${stroke}" stroke-width="1" marker-start="url(#m)" marker-end="url(#m)"/>
    <text x="${x0 + bw / 2}" y="${dimY + 14}" text-anchor="middle" ${mono} fill="${css("--text-2")}">L = ${fmt(d.length_mm || 0)} mm</text>
    <text x="${x0 + bw + 8}" y="${cy + 4}" ${mono} fill="${css("--text-2")}">h = ${fmt(d.height_mm || 0)}</text>
    <defs><marker id="m" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L6 3 L0 6" fill="${stroke}"/></marker></defs>`;
}

/* ------------------------------------------------------------------ running */
async function submitRun(ev) {
  ev?.preventDefault();
  if (state.pollTimer) return;
  const data = readForm();
  const errs = clientValidate(data);
  if (errs.length) return showErrors(errs);
  clearErrors();
  setRunning(true);
  showProgress("queued", "Sending job to the solver…");
  const r = await api("/api/runs", { method: "POST", body: JSON.stringify(data) });
  if (r.status === 422) { setRunning(false); hideProgress(); return showErrors(r.body.errors); }
  if (!r.ok) { setRunning(false); hideProgress(); return showBanner("error", "Could not start the run", `Server responded with ${r.status}.`); }
  state.runId = r.body.id;
  poll(r.body.id);
}

function poll(id) {
  clearTimeout(state.pollTimer);
  state.pollTimer = setTimeout(async () => {
    const r = await api(`/api/runs/${id}`);
    if (!r.ok) { state.pollTimer = null; setRunning(false); return showBanner("error", "Lost track of the run", "The server no longer knows this run."); }
    const st = r.body;
    if (st.state === "running") { showProgress(st.stage, st.message); return poll(id); }
    state.pollTimer = null;
    setRunning(false);
    hideProgress();
    await refreshHistory();
    if (st.state === "done") { await openRun(id); toast(`${st.name}: ${st.message}`); }
    else if (st.state === "cancelled") showBanner("info", "Run cancelled", "The solver process was stopped. No results were stored.");
    else showFailure(st);
  }, 300);
}

function showFailure(st) {
  const kind = { solver_error: "The solver run failed", invalid_results: "The solver ran, but its results failed the sanity checks",
    solver_missing: "Solver not available", internal: "Processing error" }[st.error_kind] || "Run failed";
  showBanner("error", kind, st.message, st.log_tail);
}

function setRunning(on) {
  const b = $("#run-btn");
  b.disabled = on;
  b.querySelector(".btn-label").innerHTML = on ? `<span class="spinner" aria-hidden="true"></span>Solving` : "Run analysis";
  b.querySelector("kbd").hidden = on;
  $("#cancel-btn").hidden = !on;
}

function showProgress(stage, msg) {
  $("#progress").hidden = false;
  $("#banner").hidden = true;
  const idx = STAGES.indexOf(stage);
  $$(".stepper li").forEach((li, i) => {
    li.classList.toggle("done", idx > i);
    li.classList.toggle("active", idx === i);
  });
  $("#progress-msg").textContent = msg || "";
}
function hideProgress() { $("#progress").hidden = true; }

function showBanner(kind, title, msg, log) {
  const b = $("#banner");
  b.className = "banner " + kind;
  b.innerHTML = icon(kind === "error" ? "x" : "info") + `<div><strong>${esc(title)}</strong>${esc(msg || "")}</div>` +
    (log ? `<details><summary>Solver output</summary><pre>${esc(log)}</pre></details>` : "");
  b.hidden = false;
}

async function cancelRun() {
  if (!state.runId) return;
  await api(`/api/runs/${state.runId}/cancel`, { method: "POST" });
  $("#progress-msg").textContent = "Stopping the solver";
}

/* ------------------------------------------------------------------ results */
async function openRun(id) {
  const [s, r] = await Promise.all([api(`/api/runs/${id}`), api(`/api/runs/${id}/result`)]);
  if (!s.ok) return;
  if (!r.ok) { showFailure(s.body); return; }
  state.runId = id; state.status = s.body; state.result = r.body;
  $("#banner").hidden = true;
  renderResults();
  renderVerification();
  renderFiles();
  renderHistory();
}

function renderResults() {
  const st = state.status, res = state.result, s = res.summary, inp = st.input;
  $("#empty").hidden = true; $("#results").hidden = false;
  const rEl = $("#results"); rEl.classList.remove("enter"); void rEl.offsetWidth; rEl.classList.add("enter");
  $("#run-name").textContent = st.name;
  $("#run-meta").textContent = `${KIND_LABEL[inp.load_case]} ${fmt(inp.load_value)} ${inp.load_case === "uniform" ? "N/mm" : "N"} · ` +
    `${fmt(inp.length_mm)} × ${fmt(inp.width_mm)} × ${fmt(inp.height_mm)} mm · ${res.solver.elements} elements, ` +
    `${res.solver.nodes} nodes · solved in ${res.solver.elapsed_s.toFixed(2)} s`;
  $("#warnings").innerHTML = res.warnings.map(w => `<div class="warn-box">${icon("alert")}<span>${esc(w)}</span></div>`).join("");

  const verdictText = { ok: "Below yield", marginal: "Low margin", yield: "Exceeds yield" }[s.verdict];
  // Signature: every CalculiX figure carries its theory twin in mono.
  const twin = (an, unit, fe) => `<span class="twin">theory <b>${fmt(an)}</b>${unit ? " " + unit : ""} · ${pct((fe / an - 1) * 100, 1)}</span>`;
  const firstVert = res.modes.find(m => m.kind === "vertical bending" && m.analytic_hz);
  const f1 = res.modes[0];
  const tile = (label, value, unit, sub, cls = "") =>
    `<div class="kpi"><div class="label">${label}</div><div class="value${cls}">${value}<small>${unit}</small></div><div class="sub">${sub}</div></div>`;
  $("#kpis").innerHTML =
    tile("Tip deflection", fmt(s.tip_deflection_mm), "mm",
      `${twin(s.tip_deflection_analytic_mm, "", s.tip_deflection_mm)} · L/${fmt(s.deflection_ratio, 3)}`, " accent") +
    tile("Bending stress at root", fmt(s.sigma_root_MPa), "MPa", twin(s.sigma_root_analytic_MPa, "", s.sigma_root_MPa)) +
    tile("Safety factor vs yield", fmt(s.safety_factor, 3), "",
      `<span class="status ${s.verdict}"><i></i>${verdictText}</span> · yield ${fmt(inp.yield_MPa)} MPa`) +
    tile("Lowest natural frequency", fmt(s.f1_hz), "Hz",
      f1 && f1.analytic_hz ? `${f1.kind} · ${twin(f1.analytic_hz, "", f1.frequency_hz)}`
        : `${s.f1_kind}${firstVert ? ` · vertical ${fmt(firstVert.frequency_hz)} Hz` : ""}`);

  $("#modes-list").innerHTML = res.modes.map(m => `<li><button type="button" data-mode="${res.surface.modes.findIndex(x => x.mode === m.mode)}" aria-pressed="false">
      <span class="n">${m.mode}</span><span class="kind">${esc(m.kind)}</span><span class="hz">${fmt(m.frequency_hz)} Hz</span>
      <span class="twin">${m.analytic_hz ? `theory <b>${fmt(m.analytic_hz)}</b> · ${pct(m.diff_pct, 1)}` : "no closed-form reference"}</span>
    </button></li>`).join("");

  const sel = $("#view-select");
  sel.innerHTML = `<option value="static">Static deformation</option>` +
    res.surface.modes.map((m, i) => `<option value="${i}">Mode ${m.mode} · ${fmt(m.frequency_hz)} Hz (${m.kind})</option>`).join("");
  sel.value = "static";
  $("#scale").value = 1;
  draw3d();
  drawCurve();
}

function colorscale(kind) {
  if (kind === "div") {   // diverging: orange (compression) – neutral – blue (tension)
    const mid = isDark() ? "#2e2e30" : "#ececec";
    return [[0, css("--s2")], [0.5, mid], [1, css("--s1")]];
  }
  const ramp = ["#cde2fb", "#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"];
  const r = isDark() ? [...ramp].reverse() : ramp;
  return r.map((c, i) => [i / (r.length - 1), c]);
}

function plotLayoutBase() {
  return {
    paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)",
    font: { family: "Plex Mono, ui-monospace, monospace", size: 11, color: css("--muted") },
    hoverlabel: { bgcolor: css("--surface"), bordercolor: css("--line-strong"), font: { family: "Plex Mono, ui-monospace, monospace", size: 12, color: css("--text") } },
    margin: { l: 0, r: 0, t: 0, b: 0 },
  };
}

function draw3d() {
  stopAnim();
  const res = state.result, sf = res.surface, L = state.status.input.length_mm;
  const view = $("#view-select").value;
  const mult = Number($("#scale").value);
  const isStatic = view === "static";
  const src = isStatic ? sf : sf.modes[Number(view)];
  let umax = 0;
  for (let i = 0; i < sf.x.length; i++) umax = Math.max(umax, Math.hypot(src.ux[i], src.uy[i], src.uz[i]));
  const auto = umax > 0 ? (0.12 * L) / umax : 1;
  const scale = auto * mult;
  $("#scale-out").textContent = isStatic ? `×${fmt(scale, 3)}` : `${Math.round(mult * 100)} %`;
  $("#field-wrap").hidden = !isStatic;
  $("#plot-note").textContent = isStatic
    ? `Deformation exaggerated ×${fmt(scale, 3)} for visibility · drag to rotate, scroll to zoom`
    : "Mode shape at arbitrary amplitude, animated · colour shows relative displacement";
  $$("#modes-list button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === view)));

  let intensity, title, cs, cmid;
  if (isStatic) {
    const field = $("#field-select").value;
    if (field === "vm") { intensity = sf.vm; title = "von Mises<br>MPa"; cs = colorscale("seq"); }
    else if (field === "sxx") { intensity = sf.sxx; title = "σxx<br>MPa"; cs = colorscale("div"); cmid = 0; }
    else { intensity = sf.x.map((_, i) => Math.hypot(sf.ux[i], sf.uy[i], sf.uz[i])); title = "|u|<br>mm"; cs = colorscale("seq"); }
  } else {
    intensity = sf.x.map((_, i) => Math.hypot(src.ux[i], src.uy[i], src.uz[i]) / umax);
    title = "relative"; cs = colorscale("seq");
  }
  const pos = (a) => [sf.x.map((v, i) => v + a * src.ux[i]), sf.y.map((v, i) => v + a * src.uy[i]), sf.z.map((v, i) => v + a * src.uz[i])];
  const [x, y, z] = pos(scale);
  const unit = isStatic ? ($("#field-select").value === "umag" ? " mm" : " MPa") : "";
  const mesh = {
    type: "mesh3d", x: z, y: x, z: y, i: sf.i, j: sf.j, k: sf.k, intensity, colorscale: cs, cmid,
    flatshading: false, lighting: { ambient: 0.75, diffuse: 0.5, specular: 0.05 },
    colorbar: { title: { text: title, side: "top", font: { color: css("--text-2"), size: 11 } }, thickness: 8, len: 0.6,
      outlinewidth: 0, tickfont: { color: css("--muted"), size: 11 }, x: 1, xpad: 0 },
    hovertemplate: `x %{y:.1f} mm<br>value %{intensity:.4g}${unit}<extra></extra>`,
  };
  // Undeformed outline for reference
  const { width_mm: b, height_mm: h } = state.status.input;
  const ox = [], oy = [], oz = [];
  const box = [[0, -h / 2, -b / 2], [L, -h / 2, -b / 2], [L, h / 2, -b / 2], [0, h / 2, -b / 2], [0, -h / 2, -b / 2], null,
    [0, -h / 2, b / 2], [L, -h / 2, b / 2], [L, h / 2, b / 2], [0, h / 2, b / 2], [0, -h / 2, b / 2], null,
    [L, -h / 2, -b / 2], [L, -h / 2, b / 2], null, [L, h / 2, -b / 2], [L, h / 2, b / 2]];
  for (const p of box) { ox.push(p ? p[2] : null); oy.push(p ? p[0] : null); oz.push(p ? p[1] : null); }
  const outline = { type: "scatter3d", mode: "lines", x: ox, y: oy, z: oz, hoverinfo: "skip",
    line: { color: css("--muted"), width: 1.5, dash: "dot" }, name: "undeformed", showlegend: false };

  const ax = (t) => ({ title: { text: t }, gridcolor: css("--line"), zerolinecolor: css("--line-strong"), color: css("--muted"), showbackground: false });
  // Narrow cards need the camera further out so the whole span stays in frame.
  const zoom = Math.max(1, Math.min(2.2, 900 / Math.max(320, $("#plot3d").clientWidth)));
  const layout = {
    ...plotLayoutBase(),
    scene: { aspectmode: "data", xaxis: ax("z (mm)"), yaxis: ax("x (mm)"), zaxis: ax("y (mm)"),
      domain: { x: [0, 0.94], y: [0, 1] },
      camera: { eye: { x: 3.2 * zoom, y: 0.75 * zoom, z: 1.35 * zoom }, center: { x: 0, y: 0, z: -0.2 }, up: { x: 0, y: 0, z: 1 } } },
  };
  const el = $("#plot3d");
  layout.uirevision = state.runId;   // keep the user's rotation/zoom while toggling fields on the same run
  Plotly.react(el, [mesh, outline], layout, { displaylogo: false, responsive: true, modeBarButtonsToRemove: ["toImage"] });

  if (!isStatic && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    let t = 0;
    state.anim = setInterval(() => {
      t += 0.35;
      const [ax_, ay, az] = pos(scale * Math.sin(t));
      Plotly.restyle(el, { x: [az], y: [ax_], z: [ay] }, [0]);
    }, 60);
  }
}
function stopAnim() { if (state.anim) { clearInterval(state.anim); state.anim = null; } }

function drawCurve() {
  const res = state.result;
  const fe = { x: res.curve_fe.map(p => p[0]), y: res.curve_fe.map(p => -p[1]), type: "scatter", mode: "markers",
    name: "CalculiX", marker: { size: 8, color: "rgba(0,0,0,0)", line: { width: 2, color: css("--s1") } }, hovertemplate: "x %{x:.0f} mm<br>v %{y:.4g} mm<extra>CalculiX</extra>" };
  const an = { x: res.curve_analytic.map(p => p[0]), y: res.curve_analytic.map(p => -p[1]), type: "scatter", mode: "lines",
    name: "Euler-Bernoulli", line: { width: 2, color: css("--s2") }, hovertemplate: "x %{x:.0f} mm<br>v %{y:.4g} mm<extra>Formula</extra>" };
  const step = Math.max(1, Math.ceil(fe.x.length / 30));   // thin markers so the formula line stays visible
  fe.x = fe.x.filter((_, i) => i % step === 0 || i === fe.x.length - 1);
  fe.y = fe.y.filter((_, i) => i % step === 0 || i === fe.y.length - 1);
  Plotly.react($("#plot-curve"), [fe, an], curveLayout(), { displaylogo: false, responsive: true });
}
function curveLayout() {
  const ax = (t) => ({ title: { text: t, standoff: 8, font: { color: css("--text-2"), size: 11 } }, gridcolor: css("--line"),
    zerolinecolor: css("--line-strong"), linecolor: css("--line-strong"), color: css("--muted") });
  return { ...plotLayoutBase(), margin: { l: 64, r: 8, t: 8, b: 44 }, showlegend: false, hovermode: "x unified",
    xaxis: ax("Position along span x (mm)"), yaxis: ax("Vertical displacement (mm)") };
}

function renderVerification() {
  const res = state.result;
  $("#verify-empty").hidden = true; $("#verify").hidden = false;
  const label = { pass: "Pass", deviates: "Outside tolerance", info: "For reference" };
  const graded = res.checks.filter(c => c.status !== "info");
  const passed = graded.filter(c => c.status === "pass").length;
  const allPass = passed === graded.length;
  $("#verify-summary").innerHTML =
    `<span class="status ${allPass ? "pass" : "deviates"}"><i></i><span class="big">${passed} of ${graded.length} checks within tolerance</span></span>` +
    `<span>${res.checks.length - graded.length + 1} more shown for reference</span>`;
  $("#checks-table").innerHTML = `<thead><tr><th>Quantity</th><th>Reference method</th><th class="num">CalculiX</th>
    <th class="num">Analytical</th><th class="num">Difference</th><th>Result</th></tr></thead><tbody>` +
    res.checks.map(c => `<tr><td>${esc(c.quantity)}</td><td>${esc(c.method)}${c.note ? `<div class="note">${esc(c.note)}</div>` : ""}</td>
      <td class="num">${fmt(c.fe, 5)}</td><td class="num">${fmt(c.analytic, 5)}</td><td class="num">${pct(c.diff_pct)}</td>
      <td><span class="status ${c.status}"><i></i>${label[c.status]}${c.tolerance_pct !== null ? ` (±${c.tolerance_pct} %)` : ""}</span></td></tr>`).join("") +
    `<tr><td>Peak von Mises stress (MPa)</td><td>Raw FE maximum, at the clamp corner<div class="note">Singular point: grows with mesh refinement, not used for the safety factor.</div></td>
      <td class="num">${fmt(res.summary.von_mises_peak_MPa, 5)}</td><td class="num">–</td><td class="num">–</td><td><span class="status info"><i></i>For reference</span></td></tr></tbody>`;
}

function renderFiles() {
  const id = state.runId;
  $("#files-empty").hidden = true; $("#files").hidden = false;
  const files = [["beam.inp", "Input deck generated by this app"], ["beam.dat", "Printed results: tip displacements, reactions, eigenvalues"],
    ["beam.frd", "Full nodal results (displacement, stress, mode shapes)"], ["ccx.log", "Solver console output"], ["input.json", "Inputs of this run"]];
  $("#file-list").innerHTML = files.map(([f, d]) =>
    `<li><a href="/api/runs/${id}/files/${f}" target="_blank" rel="noopener">${icon("file")}<span class="fname">${f}</span><small>${d}</small></a></li>`).join("");
  fetch(`/api/runs/${id}/files/ccx.log`).then(r => r.text()).then(t => ($("#log").textContent = t));
}

/* ------------------------------------------------------------------ history & compare */
async function refreshHistory() {
  const r = await api("/api/runs");
  state.history = r.ok ? r.body : [];
  const ids = new Set(state.history.filter(h => h.state === "done").map(h => h.id));
  state.selected = state.selected.filter(id => ids.has(id));
  renderHistory();
}

function renderHistory() {
  const h = state.history;
  $("#history-count").textContent = h.length ? String(h.length) : "";
  if (!h.length) { $("#history-table").innerHTML = `<tbody><tr><td class="note">No runs yet</td></tr></tbody>`; renderCompare(); return; }
  const stateLabel = { done: "Done", failed: "Failed", cancelled: "Cancelled", running: "Running" };
  $("#history-table").innerHTML = `<thead><tr><th></th><th>Run</th><th>Load</th><th>Material</th><th class="num">Tip δ (mm)</th>
    <th class="num">σ max (MPa)</th><th class="num">f₁ (Hz)</th><th>Status</th><th></th></tr></thead><tbody>` +
    h.map(r => {
      const s = r.summary || {}, i = r.input, done = r.state === "done";
      const mat = state.materials[i.material]?.label || "Custom";
      const checked = state.selected.includes(r.id);
      const slot = state.colorSlot[r.id];
      return `<tr${r.id === state.runId ? ' class="current"' : ""}>
        <td>${done ? `<input type="checkbox" data-select="${r.id}" ${checked ? "checked" : ""} aria-label="Compare ${esc(r.name)}">` : ""}</td>
        <td><span class="name">${checked ? `<i class="sw s${slot}" title="Series colour"></i>` : ""}${esc(r.name)}</span><div class="note">${timeAgo(r.created)}</div></td>
        <td>${KIND_LABEL[i.load_case]} ${fmt(i.load_value)} ${i.load_case === "uniform" ? "N/mm" : "N"}<div class="note">${fmt(i.length_mm)}×${fmt(i.width_mm)}×${fmt(i.height_mm)} mm</div></td>
        <td>${esc(mat)}</td>
        <td class="num">${fmt(s.tip_deflection_mm)}</td><td class="num">${fmt(s.sigma_root_MPa)}</td><td class="num">${fmt(s.f1_hz)}</td>
        <td><span class="status ${done ? "pass" : r.state === "failed" ? "yield" : "info"}"><i></i>${stateLabel[r.state]}</span></td>
        <td><div class="row-actions">
          <button class="btn small" data-load="${r.id}" title="Copy these inputs into the form">${icon("edit")}Edit inputs</button>
          ${done ? `<button class="btn small" data-open="${r.id}">Open</button>` : ""}
          <button class="btn small ghost icon-btn" data-del="${r.id}" title="Delete run" aria-label="Delete ${esc(r.name)}">${icon("trash")}</button></div></td></tr>`;
    }).join("") + "</tbody>";
  renderCompare();
}

function toggleSelect(id, on) {
  if (on) {
    if (state.selected.length >= 4) { toast("Compare up to 4 runs at a time"); renderHistory(); return; }
    state.selected.push(id);
    const used = new Set(state.selected.map(s => state.colorSlot[s]).filter(Boolean));
    state.colorSlot[id] = [1, 2, 3, 4].find(n => !used.has(n));
  } else {
    state.selected = state.selected.filter(s => s !== id);
    delete state.colorSlot[id];
  }
  renderHistory();
}

async function renderCompare() {
  const sel = state.selected;
  $("#compare").hidden = sel.length < 2;
  if (sel.length < 2) return;
  const runs = sel.map(id => state.history.find(h => h.id === id)).filter(Boolean);
  const results = await Promise.all(sel.map(id => api(`/api/runs/${id}/result`).then(r => r.body)));
  const base = runs[0];
  const mat = i => state.materials[i.material]?.label || "Custom";
  const rows = [
    ["Inputs", null],
    ["Load case", r => KIND_LABEL[r.input.load_case]],
    ["Load", r => `${fmt(r.input.load_value)} ${r.input.load_case === "uniform" ? "N/mm" : "N"}`],
    ["Length L (mm)", r => fmt(r.input.length_mm)],
    ["Section b × h (mm)", r => `${fmt(r.input.width_mm)} × ${fmt(r.input.height_mm)}`],
    ["Material", r => mat(r.input)],
    ["E (GPa)", r => fmt(r.input.E_GPa)],
    ["Mesh", r => r.input.mesh],
    ["Results", null],
    ["Tip deflection (mm)", r => r.summary.tip_deflection_mm, true],
    ["Max bending stress (MPa)", r => r.summary.sigma_root_MPa, true],
    ["Safety factor", r => r.summary.safety_factor, true],
    ["Lowest frequency (Hz)", r => r.summary.f1_hz, true],
    ["Mass (kg)", r => r.summary.mass_kg, true],
  ];
  const head = `<thead><tr><th>Quantity</th>${runs.map(r => `<th class="num"><span class="name"><i class="sw s${state.colorSlot[r.id]}"></i>${esc(r.name)}</span>${r === base ? `<div class="note">baseline</div>` : ""}</th>`).join("")}</tr></thead>`;
  const body = rows.map(([label, f, numeric]) => {
    if (!f) return `<tr class="group"><th colspan="${runs.length + 1}">${label}</th></tr>`;
    const vals = runs.map(f);
    const cells = runs.map((r, k) => {
      if (!numeric) return `<td class="num txt${k > 0 && vals[k] !== vals[0] ? " changed" : ""}">${esc(vals[k])}</td>`;
      const d = k > 0 && vals[0] ? (vals[k] / vals[0] - 1) * 100 : null;
      return `<td class="num">${fmt(vals[k])}${d !== null ? `<div class="note">${pct(d, 1)}</div>` : ""}</td>`;
    }).join("");
    return `<tr><td>${label}</td>${cells}</tr>`;
  }).join("");
  $("#compare-table").innerHTML = head + `<tbody>${body}</tbody>`;

  const traces = results.map((res, k) => ({
    x: res.curve_fe.map(p => p[0]), y: res.curve_fe.map(p => -p[1]), type: "scatter", mode: "lines",
    name: runs[k].name, line: { width: 2, color: css(`--s${state.colorSlot[runs[k].id]}`) },
    hovertemplate: `%{y:.4g} mm<extra>${esc(runs[k].name)}</extra>`,
  }));
  $("#compare-legend").innerHTML = runs.map(r => `<i class="sw s${state.colorSlot[r.id]} line"></i>${esc(r.name)}`).join("");
  Plotly.react($("#plot-compare"), traces, curveLayout(), { displaylogo: false, responsive: true });
}

async function loadInputs(id) {
  const run = state.history.find(h => h.id === id);
  if (!run) return;
  fillForm({ ...run.input, name: run.input.name + " (edited)" });
  clearErrors();
  $("#name").focus(); $("#name").select();
  toast("Inputs copied to the form");
}

/* Two-step delete in place of a browser dialog: the first click arms the button for 4 s. */
async function deleteRun(id, btn) {
  if (!btn.classList.contains("danger")) {
    btn.classList.add("danger"); btn.classList.remove("icon-btn", "ghost");
    btn.innerHTML = `${icon("trash")}Delete`;
    btn.setAttribute("aria-label", "Confirm delete");
    clearTimeout(btn._t); btn._t = setTimeout(renderHistory, 4000);
    return;
  }
  clearTimeout(btn._t);
  await api(`/api/runs/${id}`, { method: "DELETE" });
  if (state.runId === id) {
    state.runId = null; state.result = null;
    $("#results").hidden = true; $("#empty").hidden = false;
    $("#verify").hidden = true; $("#verify-empty").hidden = false;
    $("#files").hidden = true; $("#files-empty").hidden = false;
  }
  state.selected = state.selected.filter(s => s !== id);
  await refreshHistory();
}

/* ------------------------------------------------------------------ tabs & init */
function selectTab(name) {
  $$(".tabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
  $$(".tabpanel").forEach(p => (p.hidden = p.dataset.panel !== name));
  if (name === "results" && state.result) { Plotly.Plots.resize($("#plot3d")); Plotly.Plots.resize($("#plot-curve")); }
  if (name === "compare") renderCompare();
}

async function init() {
  const [h, m, d] = await Promise.all([api("/api/health"), api("/api/materials"), api("/api/defaults")]);
  const pill = $("#solver-pill");
  if (h.ok && h.body.solver_found) { pill.className = "solver ok"; pill.innerHTML = `<i class="dot"></i><span>CalculiX ${esc(h.body.version)} connected</span>`; }
  else { pill.className = "solver bad"; pill.innerHTML = `<i class="dot"></i><span>Solver not found</span>`; showBanner("error", "CalculiX solver not found", h.body?.message || ""); }

  state.materials = m.body || {};
  state.defaults = d.body;
  $("#material").innerHTML = Object.entries(state.materials).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join("") +
    `<option value="custom">Custom</option>`;
  fillForm({ ...state.defaults, name: "Baseline" });

  const f = $("#form");
  f.addEventListener("submit", submitRun);
  f.addEventListener("input", e => {
    if (MAT_FIELDS.includes(e.target.name)) {
      const p = state.materials[f.material.value];
      if (p && Number(f[e.target.name].value) !== p[e.target.name === "rho_kg_m3" ? "rho" : e.target.name]) f.material.value = "custom";
    }
    e.target.closest(".field")?.classList.remove("invalid");
    e.target.closest(".field")?.querySelector(".err")?.remove();
    onFormChange();
  });
  f.material.addEventListener("change", () => {
    const p = state.materials[f.material.value];
    if (p) { f.E_GPa.value = p.E_GPa; f.nu.value = p.nu; f.rho_kg_m3.value = p.rho; f.yield_MPa.value = p.yield_MPa; }
  });
  $("#cancel-btn").addEventListener("click", cancelRun);
  $("#reset-btn").addEventListener("click", () => { fillForm({ ...state.defaults, name: "Baseline" }); clearErrors(); });
  document.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") submitRun(e); });

  $$(".tabs button").forEach(b => b.addEventListener("click", () => selectTab(b.dataset.tab)));
  $("#view-select").addEventListener("change", draw3d);
  $("#field-select").addEventListener("change", draw3d);
  $("#scale").addEventListener("input", draw3d);
  $("#modes-list").addEventListener("click", e => {
    const b = e.target.closest("[data-mode]");
    if (!b || b.dataset.mode === "-1") return;
    const sel = $("#view-select");
    sel.value = sel.value === b.dataset.mode ? "static" : b.dataset.mode;   // click again to return to the static view
    draw3d();
  });
  $("#history-table").addEventListener("click", e => {
    const t = e.target.closest("[data-open],[data-del],[data-load]");
    if (!t) return;
    if (t.dataset.open) { openRun(t.dataset.open); selectTab("results"); }
    if (t.dataset.del) deleteRun(t.dataset.del, t);
    if (t.dataset.load) loadInputs(t.dataset.load);
  });
  $("#history-table").addEventListener("change", e => {
    if (e.target.dataset.select) toggleSelect(e.target.dataset.select, e.target.checked);
  });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    onFormChange(); if (state.result) { draw3d(); drawCurve(); renderCompare(); }
  });

  await refreshHistory();
  const latest = state.history.find(r => r.state === "done");
  if (latest) await openRun(latest.id);
  const tab = location.hash.slice(1);
  if (["results", "verify", "compare", "files"].includes(tab)) {
    if (tab === "compare") state.history.filter(r => r.state === "done").slice(0, 2).reverse().forEach(r => toggleSelect(r.id, true));
    selectTab(tab);
  }
  const running = state.history.find(r => r.state === "running");
  if (running) { state.runId = running.id; setRunning(true); poll(running.id); }
}

init();
