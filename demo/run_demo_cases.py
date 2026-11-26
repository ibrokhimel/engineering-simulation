"""Runs the demonstration cases through the real CalculiX pipeline and writes
docs/verification.md with FE-vs-analytical tables.

Usage:  .venv\\Scripts\\python -m demo.run_demo_cases
"""

from __future__ import annotations

import tempfile
import time
from datetime import datetime
from pathlib import Path

from app.model import BeamInput
from app.runner import solver_version
from app.service import RunStore

ROOT = Path(__file__).resolve().parent.parent

CASES = [
    ("A. Steel S355, 1 kN tip load (baseline)", BeamInput(name="A")),
    ("B. Aluminium 6061-T6, same geometry and load", BeamInput(
        name="B", material="aluminium_6061", E_GPa=68.9, nu=0.33, rho_kg_m3=2700, yield_MPa=276)),
    ("C. Steel S355, 5 N/mm uniform load", BeamInput(name="C", load_case="uniform", load_value=5)),
    ("D. Short deep beam L/h = 3 (theory limit)", BeamInput(name="D", length_mm=300)),
]
FAIL_CASES = [
    ("E. No supports (rigid-body motion)", BeamInput(name="E", support="none", mesh="coarse")),
    ("F. Load far beyond linear range (20 MN)", BeamInput(name="F", load_value=2e7, mesh="coarse")),
]


def wait(store, inp):
    st = store.submit(inp)
    while store.status(st["id"])["state"] == "running":
        time.sleep(0.1)
    return store.status(st["id"]), store.result(st["id"])


def f(v, d=4):
    return "–" if v is None else f"{v:.{d}g}"


def main():
    store = RunStore(Path(tempfile.mkdtemp()) / "runs")
    out = [
        "# Verification report",
        "",
        f"Generated {datetime.now():%Y-%m-%d %H:%M} by `demo/run_demo_cases.py` with CalculiX {solver_version()}.",
        "Every number in the CalculiX column comes from a real solver run (parsed from `.frd`/`.dat`).",
        "",
    ]
    summaries = []
    for title, inp in CASES:
        st, res = wait(store, inp)
        out += [f"## {title}", ""]
        if st["state"] != "done":
            out += [f"**{st['state']}**: {st['message']}", ""]
            continue
        s = res["solver"]
        out += [f"Mesh {s['divisions'][0]}×{s['divisions'][1]}×{s['divisions'][2]} C3D20R "
                f"({s['elements']} elements, {s['nodes']} nodes), solve time {s['elapsed_s']:.2f} s.", ""]
        for w in res["warnings"]:
            out += [f"> ⚠ {w}", ""]
        out += ["| Quantity | Reference | CalculiX | Analytical | Diff | Status |", "|---|---|---:|---:|---:|---|"]
        for c in res["checks"]:
            tol = f" (±{c['tolerance_pct']}%)" if c["tolerance_pct"] is not None else ""
            out.append(f"| {c['quantity']} | {c['method']} | {f(c['fe'], 5)} | {f(c['analytic'], 5)} | "
                       f"{c['diff_pct']:+.2f}% | {c['status']}{tol} |")
        out.append("")
        summaries.append((inp.name, res["summary"]))

    out += ["## Comparison of conditions A and B", "",
            "| Result | A: steel | B: aluminium | B / A | Expected ratio |", "|---|---:|---:|---:|---|"]
    a, b = summaries[0][1], summaries[1][1]
    out += [
        f"| Tip deflection (mm) | {f(a['tip_deflection_mm'])} | {f(b['tip_deflection_mm'])} | "
        f"{b['tip_deflection_mm'] / a['tip_deflection_mm']:.3f} | E_steel/E_alu = {210 / 68.9:.3f} |",
        f"| Max bending stress (MPa) | {f(a['sigma_root_MPa'])} | {f(b['sigma_root_MPa'])} | "
        f"{b['sigma_root_MPa'] / a['sigma_root_MPa']:.3f} | 1.000 (statically determinate) |",
        f"| Lowest frequency (Hz) | {f(a['f1_hz'])} | {f(b['f1_hz'])} | {b['f1_hz'] / a['f1_hz']:.3f} | "
        f"√((E/ρ)_alu/(E/ρ)_steel) = {((68.9 / 2700) / (210 / 7850)) ** 0.5:.3f} |",
        f"| Safety factor | {f(a['safety_factor'])} | {f(b['safety_factor'])} | "
        f"{b['safety_factor'] / a['safety_factor']:.3f} | yield ratio 276/355 = {276 / 355:.3f} |",
        "",
        "## Failure handling", "",
        "| Case | Outcome | Message shown to the user |", "|---|---|---|",
    ]
    for title, inp in FAIL_CASES:
        st, _ = wait(store, inp)
        out.append(f"| {title} | {st['state']} ({st.get('error_kind', '')}) | {st['message']} |")
    out.append("")
    path = ROOT / "docs" / "verification.md"
    path.write_text("\n".join(out), encoding="utf-8")
    print(f"wrote {path}")


if __name__ == "__main__":
    main()
