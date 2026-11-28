"""Record a captioned walkthrough of Beam FEA Studio with Playwright.

Usage: start the server (empty runs/ folder), then
    python demo/record_video.py <output-dir>
Needs `pip install playwright` and `playwright install ffmpeg`; drives the installed Chrome.
The .webm it writes is converted to demo/demo.mp4 with ffmpeg (libx264, yuv420p).
"""
import sys, time, json
from pathlib import Path
from playwright.sync_api import sync_playwright

OUT = Path(sys.argv[1])
BASE = "http://localhost:8004"

CAPTION_JS = """
(t) => {
  let el = document.getElementById('__cap');
  if (!el) {
    el = document.createElement('div'); el.id='__cap';
    Object.assign(el.style, {position:'fixed', left:'50%', bottom:'28px', transform:'translateX(-50%)',
      maxWidth:'80%', padding:'12px 22px', borderRadius:'12px', background:'rgba(15,23,42,.88)',
      color:'#fff', font:'600 20px/1.35 system-ui,Segoe UI,sans-serif', zIndex:2147483647,
      textAlign:'center', boxShadow:'0 8px 30px rgba(0,0,0,.35)', pointerEvents:'none', transition:'opacity .25s'});
    document.body.appendChild(el);
  }
  el.style.opacity = t ? '1' : '0';
  if (t) el.textContent = t;
}
"""


def main():
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome")
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, record_video_dir=str(OUT),
                            record_video_size={"width": 1440, "height": 900})
        pg = ctx.new_page()
        pg.goto(BASE)
        pg.wait_for_selector("text=Steel beam", timeout=30000)

        def cap(t, hold=0):
            pg.evaluate(CAPTION_JS, t)
            if hold: pg.wait_for_timeout(hold)

        def wait_idle(timeout=180):
            pg.wait_for_timeout(1500)
            t0 = time.time()
            while time.time() - t0 < timeout:
                runs = pg.request.get(BASE + "/api/runs").json()
                items = runs if isinstance(runs, list) else runs.get("runs", [])
                if not any(r.get("state") == "running" for r in items):
                    break
                pg.wait_for_timeout(700)
            pg.wait_for_timeout(1500)

        def scroll(px, steps=8, pause=180):
            for _ in range(steps):
                pg.mouse.wheel(0, px / steps); pg.wait_for_timeout(pause)

        def pick(combo, text):
            pg.get_by_role("combobox", name=combo).click(); pg.wait_for_timeout(600)
            pg.get_by_role("option", name=text).first.click(); pg.wait_for_timeout(600)

        def run():
            pg.keyboard.press("Control+Enter")

        pg.mouse.move(700, 450)
        cap("Beam FEA Studio: a web UI that drives the CalculiX 2.24 finite element solver", 3500)
        cap("Top bar: the backend found ccx and reports its version (green dot = connected)", 3000)

        # Condition A
        cap("Condition A: 1 m steel cantilever (S355), 1 kN tip load", 1500)
        pg.get_by_role("button", name="Steel beam").click()
        cap("Running: mesh, write input deck, CalculiX solve, read results. Real solver, no canned values")
        wait_idle()
        cap("Verdict first: safety gauge, stress vs strength, tip deflection", 4000)
        pg.mouse.move(1000, 500)
        scroll(500)
        cap("Every key number carries its difference from beam theory", 3500)
        scroll(700)
        cap("3D result from the real mesh, plus vibration modes from a frequency step", 3500)
        scroll(-1200, steps=6)

        # Verification
        pg.get_by_role("tab", name="Verification").click()
        cap("Verification: each result is checked against Timoshenko / Euler-Bernoulli theory", 4000)
        scroll(600)
        pg.wait_for_timeout(2000)
        scroll(-600, steps=4)
        pg.get_by_role("tab", name="Results").click(); pg.wait_for_timeout(800)

        # Condition B
        cap("Condition B: same beam, aluminium 6061-T6", 1500)
        pg.get_by_role("button", name="Change inputs").click(); pg.wait_for_timeout(900)
        pick("Material", "Aluminium 6061-T6")
        pg.get_by_role("button", name="More options").click(); pg.wait_for_timeout(700)
        name = pg.locator("input:visible").first
        name.fill("Aluminium, tip load"); pg.wait_for_timeout(700)
        cap("Run again (Ctrl+Enter)")
        run(); wait_idle()
        cap("Aluminium: deflection about 3x larger (E ratio), stress unchanged", 4500)

        # Compare
        cap("Compare the two runs", 800)
        try:
            pg.get_by_role("button", name="Compare with previous").click()
        except Exception:
            pg.get_by_role("tab", name="Compare").click()
        pg.wait_for_timeout(1500)
        cap("Changed inputs highlighted, % change from baseline, deflection curves overlaid", 4500)
        scroll(600); pg.wait_for_timeout(2500); scroll(-600, steps=4)

        # Invalid input
        pg.get_by_role("tab", name="Results").click(); pg.wait_for_timeout(800)
        cap("Invalid input: length -5 mm", 800)
        try:
            pg.get_by_role("button", name="Change inputs").click(); pg.wait_for_timeout(700)
        except Exception:
            pass
        pg.get_by_role("button", name="Type an exact length").click(); pg.wait_for_timeout(500)
        pg.keyboard.press("Control+A"); pg.keyboard.type("-5", delay=120); pg.keyboard.press("Enter")
        pg.wait_for_timeout(600)
        run(); pg.wait_for_timeout(1200)
        cap("Field-level message; nothing is sent to the solver", 4000)
        pg.get_by_role("button", name="Restore default inputs").click(); pg.wait_for_timeout(1000)

        # Failed execution
        cap("Failed execution: remove the support, so the beam is unconstrained", 1000)
        more = pg.get_by_role("combobox", name="Support")
        if not more.is_visible():
            pg.get_by_role("button", name="More options").click(); pg.wait_for_timeout(600)
        pg.get_by_role("combobox", name="Support").click(); pg.wait_for_timeout(600)
        pg.get_by_role("combobox", name="Support").focus()
        pg.keyboard.press("ArrowDown"); pg.wait_for_timeout(400)
        pg.keyboard.press("ArrowDown"); pg.wait_for_timeout(400); pg.keyboard.press("Enter")
        pg.wait_for_timeout(700)
        print("support:", pg.get_by_role("combobox", name="Support").inner_text())
        run(); wait_idle()
        cap("CalculiX exits 'successfully' with absurd displacements; the app catches it and explains", 5500)

        # Files
        pg.get_by_role("tab", name="Files").click(); pg.wait_for_timeout(1000)
        cap("Files: the real beam.inp / beam.dat the solver read and wrote", 4000)
        cap("Source: github.com/ibrokhimel/engineering-simulation, see README for setup and verification", 3500)
        cap("", 500)
        vpath = pg.video.path()
        ctx.close(); b.close()
        print("VIDEO", vpath)


main()
