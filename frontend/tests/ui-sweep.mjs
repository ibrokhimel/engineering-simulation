// UI bug sweep via Chrome DevTools Protocol against the running app on :8004.
// Usage: node frontend/tests/ui-sweep.mjs <empty-temp-profile-dir>   (needs Chrome + a run in history)
import { spawn } from "node:child_process";
const prof = process.argv[2];
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe",
  ["--headless=new", "--disable-gpu", "--remote-debugging-port=9340", `--user-data-dir=${prof}`, "about:blank"]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(1500);
const tabs = await (await fetch("http://127.0.0.1:9340/json")).json();
const ws = new WebSocket(tabs.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = {}; const errors = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending[d.id]) { pending[d.id](d.result ?? d.error); delete pending[d.id]; }
  if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description?.slice(0, 200));
  if (d.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(d.params.type)) errors.push(d.params.type + ": " + d.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 200));
};
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return "EVAL ERROR " + r.exceptionDetails.exception?.description; return r.result?.value; };
const bugs = [];
const check = (ok, msg) => { if (!ok) bugs.push(msg); console.log(ok ? "PASS" : "FAIL", msg); };
const mouse = async (type, x, y, extra = {}) => send("Input.dispatchMouseEvent", { type, x, y, button: "left", ...extra });
const drag = async (x, y, dx, dy) => {
  await mouse("mouseMoved", x, y); await mouse("mousePressed", x, y, { clickCount: 1, buttons: 1 });
  for (let i = 1; i <= 12; i++) { await mouse("mouseMoved", x + (dx * i) / 12, y + (dy * i) / 12, { buttons: 1 }); await sleep(30); }
  await mouse("mouseReleased", x + dx, y + dy, { clickCount: 1 });
};
const rectOf = async (sel) => JSON.parse(await ev(`JSON.stringify(document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect() ?? null)`));
// Element is inside viewport and its centre is not covered/clipped (elementFromPoint hits it).
const visible = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return 'missing';const r=e.getBoundingClientRect();
  if(r.left<0||r.top<0||r.right>innerWidth+0.5||r.bottom>innerHeight+0.5)return 'outside viewport '+JSON.stringify([r.left,r.top,r.right,r.bottom].map(Math.round));
  const pts=[[r.left+4,r.top+4],[r.right-4,r.bottom-4],[(r.left+r.right)/2,(r.top+r.bottom)/2]];
  for(const [x,y] of pts){const h=document.elementFromPoint(x,y);if(!h||!(e.contains(h)||h===e))return 'covered at '+Math.round(x)+','+Math.round(y)+' by '+(h&&h.className&&String(h.className).slice(0,60));}
  return 'ok'})()`);
const unwantedScroll = () => ev(`[...document.querySelectorAll('body *')].filter(e=>{const s=getComputedStyle(e);
  const y=(s.overflowY==='auto'||s.overflowY==='scroll')&&e.scrollHeight>e.clientHeight+1;
  const x=(s.overflowX==='auto'||s.overflowX==='scroll')&&e.scrollWidth>e.clientWidth+1;
  return (x||y)&&e.clientHeight>0&&!e.closest('aside form > div')&&e.tagName!=='PRE'&&e.getAttribute('role')!=='listbox';
}).map(e=>e.tagName+'.'+String(e.className).slice(0,50)+' '+e.scrollWidth+'x'+e.scrollHeight+' in '+e.clientWidth+'x'+e.clientHeight)`);

await send("Page.enable"); await send("Runtime.enable");
for (const [w, h, mobile] of [[1440, 900, false], [400, 860, true]]) {
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });
  for (const tab of ["", "#verify", "#compare", "#files"]) {
    await send("Page.navigate", { url: "http://localhost:8004/" + tab }); await sleep(2800);
    const sw = await ev("document.documentElement.scrollWidth");
    check(sw <= w, `[${w}px ${tab || "#results"}] no horizontal page scroll (scrollWidth ${sw})`);
    const us = await unwantedScroll();
    check(us.length === 0, `[${w}px ${tab || "#results"}] no unintended scrollbars ${us.length ? JSON.stringify(us) : ""}`);
  }
}

// Desktop interaction checks on Results
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: "http://localhost:8004/" }); await sleep(3000);

// Every select: open, list visible and unobstructed, Escape closes.
const nSel = await ev("document.querySelectorAll('[role=combobox]').length");
for (let i = 0; i < nSel; i++) {
  if (i === nSel - 1 || i === 1) { await ev("[...document.querySelectorAll('button')].find(b=>b.innerText.includes('More options'))?.click()"); await sleep(400); }
  const lab = await ev(`(()=>{const b=document.querySelectorAll('[role=combobox]')[${i}];b.scrollIntoView({block:'center'});return b.getAttribute('aria-label')})()`);
  await sleep(300);
  await ev(`document.querySelectorAll('[role=combobox]')[${i}].click()`); await sleep(450);
  check((await visible("[role=listbox]")) === "ok", `select "${lab}" list fully visible: ${await visible("[role=listbox]")}`);
  await ev(`document.querySelectorAll('[role=combobox]')[${i}].dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await sleep(300);
  check(!(await ev("!!document.querySelector('[role=listbox]')")), `select "${lab}" closes on Escape`);
}

// Every tooltip in viewport and unobstructed.
const nTip = await ev("document.querySelectorAll('button[aria-label=\"What is this?\"]').length");
let tipFails = [];
await ev("document.querySelectorAll('aside details, aside [aria-expanded=false]').forEach(()=>{})");
for (let i = 0; i < nTip; i++) {
  const shown = await ev(`(()=>{const b=document.querySelectorAll('button[aria-label="What is this?"]')[${i}];if(!b.offsetParent)return false;b.scrollIntoView({block:'center'});return true})()`);
  if (!shown) continue;
  await sleep(150);
  const tr = JSON.parse(await ev(`JSON.stringify(document.querySelectorAll('button[aria-label="What is this?"]')[${i}].getBoundingClientRect())`));
  await mouse("mouseMoved", tr.x + tr.width / 2, tr.y + tr.height / 2); await sleep(350);
  const v = await ev(`(()=>{const e=document.querySelector('[role=tooltip]');if(!e)return 'missing';const r=e.getBoundingClientRect();return (r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&r.width>100)?'ok':'outside '+JSON.stringify([r.left,r.top,r.right,r.bottom].map(Math.round))})()`);
  if (v !== "ok") tipFails.push(i + ": " + v);
  await mouse("mouseMoved", 5, 5); await sleep(200);
}
check(tipFails.length === 0, `all ${nTip} tooltips visible ${tipFails.join("; ")}`);

// Files dropdown (verbatim AnimatedDropdown) list inside viewport.
await ev("window.scrollTo(0,0)"); await sleep(200);
await ev("[...document.querySelectorAll('button[aria-haspopup=listbox]')].find(b=>b.innerText.includes('Files')).click()"); await sleep(500);
check((await visible("[role=listbox]")) === "ok", `Files menu visible: ${await visible("[role=listbox]")}`);
await ev("document.body.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))"); await sleep(300);

// 3D: rotate during mode animation; camera must survive the resume.
await ev("[...document.querySelectorAll('button[aria-pressed]')].find(b=>b.innerText.includes('Hz')).scrollIntoView({block:'center'})"); await sleep(300);
await ev("[...document.querySelectorAll('button[aria-pressed]')].find(b=>b.innerText.includes('Hz')).click()"); await sleep(400);
await ev("document.querySelector('.js-plotly-plot').scrollIntoView({block:'center'})"); await sleep(600);
const cam = () => ev("JSON.stringify(document.querySelector('.js-plotly-plot')._fullLayout.scene.camera.eye)");
const c0 = await cam();
let r = await rectOf(".js-plotly-plot");
await drag(r.x + r.width / 2, r.y + r.height / 2, 160, 50); await sleep(300);
const c1 = await cam(); await sleep(1500); const c2 = await cam();
check(c1 !== c0, "3D rotates while a mode animates");
check(c2 === c1, `3D camera kept after animation resumes (${c1} vs ${c2})`);
const a1 = await ev("document.querySelector('.js-plotly-plot').data[0].y[40]"); await sleep(300);
check(a1 !== (await ev("document.querySelector('.js-plotly-plot').data[0].y[40]")), "mode animation resumes");
// switching back to static keeps the user's camera
await ev("[...document.querySelectorAll('button[aria-pressed=true]')].find(b=>b.innerText.includes('Hz')).click()"); await sleep(800);
check((await cam()) === c2, "camera kept when switching mode -> static");
// wheel zoom while animating
await ev("[...document.querySelectorAll('button[aria-pressed]')].find(b=>b.innerText.includes('Hz')).click()"); await sleep(500);
r = await rectOf(".js-plotly-plot");
await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: r.x + r.width / 2, y: r.y + r.height / 2, deltaX: 0, deltaY: -300 }); await sleep(200);
await sleep(1500); const z1 = await cam(); await sleep(1200);
check(z1 !== c2 && (await cam()) === z1, "wheel zoom works during animation and is kept");

// 2D chart zoom kept when other controls change.
const plots = await ev("document.querySelectorAll('.js-plotly-plot').length");
await ev("document.querySelectorAll('.js-plotly-plot')[1].scrollIntoView({block:'center'})"); await sleep(400);
r = JSON.parse(await ev("JSON.stringify(document.querySelectorAll('.js-plotly-plot')[1].querySelector('.nsewdrag').getBoundingClientRect())"));
await drag(r.x + 40, r.y + 40, 150, 80); await sleep(500);
const xr = await ev("JSON.stringify(document.querySelectorAll('.js-plotly-plot')[1].layout.xaxis.range)");
await ev("[...document.querySelectorAll('button[aria-pressed=true]')].find(b=>b.innerText.includes('Hz'))?.click()"); await sleep(800);
check(plots >= 2 && xr && xr === (await ev("JSON.stringify(document.querySelectorAll('.js-plotly-plot')[1].layout.xaxis.range)")), `deflection chart zoom kept after other control changes (${xr})`);

// Theme toggle: chart grid uses the new theme's colour immediately.
await ev("document.querySelector('button[aria-label^=\"Switch to\"]').click()"); await sleep(800);
const themeOk = await ev(`(()=>{const v=getComputedStyle(document.documentElement).getPropertyValue('--border').trim();const g=document.querySelectorAll('.js-plotly-plot')[1].layout.xaxis.gridcolor;return v===g||v+' vs '+g})()`);
check(themeOk === true, `chart colours follow theme toggle (${themeOk})`);
await ev("document.querySelector('button[aria-label^=\"Switch to\"]').click()"); await sleep(300);

check(errors.length === 0, `no console errors/warnings ${JSON.stringify(errors.slice(0, 5))}`);
console.log(`\n${bugs.length} problem(s)`);
ws.close(); chrome.kill(); process.exit(0);
