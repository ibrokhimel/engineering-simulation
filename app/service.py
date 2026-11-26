"""Orchestrates one analysis: validate -> mesh -> write deck -> run ccx -> parse -> verify.

Each run lives in runs/<id>/ with the solver files (beam.inp, beam.dat, beam.frd, ccx.log)
plus input.json and result.json, so history survives restarts and every number shown
in the UI can be traced back to a solver file.
"""

from __future__ import annotations

import json
import math
import shutil
import threading
import time
import traceback
import uuid
from datetime import datetime
from pathlib import Path

import numpy as np

from . import analytic
from .inp_writer import write_inp
from .mesh import build_mesh, surface_triangles
from .model import BeamInput, LoadCase, mesh_divisions
from .results_parser import parse_dat, parse_frd
from .runner import ROOT, SolverCancelled, SolverFailed, SolverNotFound, run_ccx

RUNS_DIR = ROOT / "runs"


class ResultsInvalid(RuntimeError):
    """Solver finished but its output fails physical sanity checks."""

JOB = "beam"
STAGES = ["queued", "meshing", "writing_input", "solving", "parsing", "done"]


class RunStore:
    def __init__(self, base: Path = RUNS_DIR):
        self.base = base
        self.base.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._status: dict[str, dict] = {}
        self._cancel: dict[str, threading.Event] = {}
        self._solver_lock = threading.Lock()  # one solver process at a time

    # ---------- queries ----------
    def list(self) -> list[dict]:
        items = []
        for d in self.base.iterdir():
            st = self.status(d.name)
            if st:
                items.append(st)
        return sorted(items, key=lambda s: s["created"], reverse=True)

    def status(self, run_id: str) -> dict | None:
        with self._lock:
            if run_id in self._status:
                return dict(self._status[run_id])
        f = self.base / run_id / "status.json"
        if not f.is_file():
            return None
        st = json.loads(f.read_text())
        if st.get("state") == "running" and run_id not in self._cancel:
            # Left over from a previous server process that stopped mid-run.
            st.update(state="failed", message="Interrupted: the server stopped during this run.",
                      error_kind="internal")
            f.write_text(json.dumps(st, indent=2))
        return st

    def result(self, run_id: str) -> dict | None:
        f = self.base / run_id / "result.json"
        return json.loads(f.read_text()) if f.is_file() else None

    def run_dir(self, run_id: str) -> Path:
        d = (self.base / run_id).resolve()
        if d.parent != self.base.resolve():
            raise ValueError("bad run id")
        return d

    # ---------- commands ----------
    def submit(self, inp: BeamInput) -> dict:
        run_id = datetime.now().strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:4]
        d = self.base / run_id
        d.mkdir()
        (d / "input.json").write_text(inp.model_dump_json(indent=2))
        st = {"id": run_id, "name": inp.name, "created": time.time(), "stage": "queued",
              "state": "running", "message": "Waiting for solver", "input": inp.model_dump(mode="json"),
              "warnings": inp.warnings()}
        self._set(run_id, st)
        self._cancel[run_id] = threading.Event()
        threading.Thread(target=self._execute, args=(run_id, inp), daemon=True).start()
        return st

    def cancel(self, run_id: str) -> bool:
        ev = self._cancel.get(run_id)
        if ev is None:
            return False
        ev.set()
        return True

    def delete(self, run_id: str) -> bool:
        st = self.status(run_id)
        if st is None:
            return False
        if st["state"] == "running":
            self.cancel(run_id)
        shutil.rmtree(self.run_dir(run_id), ignore_errors=True)
        with self._lock:
            self._status.pop(run_id, None)
        return True

    # ---------- internals ----------
    def _set(self, run_id: str, st: dict) -> None:
        with self._lock:
            self._status[run_id] = st
        (self.base / run_id / "status.json").write_text(json.dumps(st, indent=2))

    def _stage(self, run_id: str, stage: str, message: str) -> None:
        st = self.status(run_id)
        st.update(stage=stage, message=message)
        self._set(run_id, st)

    def _finish(self, run_id: str, state: str, message: str, **extra) -> None:
        st = self.status(run_id)
        st.update(state=state, message=message, finished=time.time(), **extra)
        if state == "done":
            st["stage"] = "done"
        self._set(run_id, st)
        self._cancel.pop(run_id, None)
        with self._lock:
            self._status.pop(run_id, None)  # from now on served from disk

    def _execute(self, run_id: str, inp: BeamInput) -> None:
        d = self.base / run_id
        cancel = self._cancel[run_id]
        try:
            with self._solver_lock:
                if cancel.is_set():
                    raise SolverCancelled("Run cancelled by user.")
                self._stage(run_id, "meshing", "Generating hexahedral mesh")
                nx, ny, nz = mesh_divisions(inp)
                mesh = build_mesh(inp.length_mm, inp.height_mm, inp.width_mm, nx, ny, nz)

                self._stage(run_id, "writing_input", f"Writing CalculiX deck ({len(mesh.elements)} elements)")
                (d / f"{JOB}.inp").write_text(write_inp(inp, mesh))

                self._stage(run_id, "solving", "CalculiX is solving (static + modal)")
                solver = run_ccx(d, JOB, cancel=cancel)

            self._stage(run_id, "parsing", "Reading results and comparing with beam theory")
            result = postprocess(inp, mesh, d)
            result["solver"] = {"elapsed_s": solver.elapsed_s, "elements": len(mesh.elements),
                                "nodes": len(mesh.nodes), "divisions": [nx, ny, nz],
                                "element_type": "C3D20R"}
            (d / "result.json").write_text(json.dumps(result))
            self._finish(run_id, "done", f"Solved in {solver.elapsed_s:.2f} s",
                         summary=result["summary"])
        except SolverCancelled as e:
            self._finish(run_id, "cancelled", str(e))
        except SolverNotFound as e:
            self._finish(run_id, "failed", str(e), error_kind="solver_missing")
        except SolverFailed as e:
            self._finish(run_id, "failed", friendly_solver_error(str(e), e.log),
                         error_kind="solver_error", raw_error=str(e), log_tail=e.log[-3000:])
        except ResultsInvalid as e:
            log = (d / "ccx.log").read_text(errors="replace") if (d / "ccx.log").is_file() else ""
            self._finish(run_id, "failed", str(e), error_kind="invalid_results", log_tail=log[-3000:])
        except Exception as e:  # parsing or unexpected errors
            (d / "traceback.txt").write_text(traceback.format_exc())
            self._finish(run_id, "failed", f"Unexpected error while processing results: {e}",
                         error_kind="internal")


def friendly_solver_error(err: str, log: str) -> str:
    text = (err + "\n" + log).lower()
    if "singular" in text or "zero pivot" in text or "not positive definite" in text:
        return ("The stiffness matrix is singular: the model can move as a rigid body. "
                "Check that the beam is supported.")
    if "time limit" in text:
        return err
    if "nonpositive jacobian" in text or "negative jacobian" in text:
        return "The mesh contains distorted elements (non-positive Jacobian)."
    return f"CalculiX reported an error: {err}"


# ------------------------------------------------------------------ post-processing

def _von_mises(s: list[float]) -> float:
    sxx, syy, szz, sxy, syz, szx = s[:6]
    return math.sqrt(0.5 * ((sxx - syy) ** 2 + (syy - szz) ** 2 + (szz - sxx) ** 2)
                     + 3 * (sxy ** 2 + syz ** 2 + szx ** 2))


def _pct(fe: float, ref: float) -> float:
    return (fe - ref) / ref * 100 if ref else float("nan")


def _classify_mode(part: list[float], b: float, h: float) -> str:
    # Participation factors: translations X,Y,Z then rotations; scale torsion by section radius.
    r = math.sqrt((b * b + h * h) / 12)
    scores = {"axial": abs(part[0]), "vertical bending": abs(part[1]),
              "lateral bending": abs(part[2]), "torsion": abs(part[3]) / r}
    return max(scores, key=scores.get)


def postprocess(inp: BeamInput, mesh, d: Path) -> dict:
    frd = parse_frd(d / f"{JOB}.frd")
    dat = parse_dat(d / f"{JOB}.dat")
    ref = analytic.solve(inp)
    L, h, b = inp.length_mm, inp.height_mm, inp.width_mm

    disp = frd.get("DISP", "static")
    stress = frd.get("STRESS", "static")
    if disp is None or stress is None:
        raise ValueError("static displacement/stress results missing from .frd")

    ids = np.array(sorted(frd.nodes))
    xyz = np.array([frd.nodes[i] for i in ids])
    U = np.array([disp.data[i][:3] for i in ids])
    S = np.array([stress.data[i][:6] for i in ids])
    # Sanity checks: ccx happily "solves" a singular system and returns garbage, so the
    # results must be validated before they are shown as engineering answers.
    if not (np.isfinite(U).all() and np.isfinite(S).all()):
        raise ResultsInvalid("The solver returned non-numeric values (NaN/Inf).")
    u_max = float(np.abs(U).max())
    if u_max > 0.5 * L:
        raise ResultsInvalid(
            f"Non-physical result: displacement of {u_max:.3g} mm exceeds half the span. "
            "The model is not adequately supported (rigid-body motion) or the load is far beyond "
            "the range of a linear analysis.")
    vm = np.array([_von_mises(s) for s in S])
    tol = 1e-6 * max(L, h, b)

    tip = np.isclose(xyz[:, 0], L, atol=tol)
    tip_defl = -float(U[tip, 1].mean())

    # Bending stress at mid-span, top fibre (away from clamp and load, St-Venant).
    mid_top = np.isclose(xyz[:, 0], L / 2, atol=tol) & np.isclose(xyz[:, 1], h / 2, atol=tol)
    sigma_mid = float(np.abs(S[mid_top, 0]).mean())

    # Root bending stress. Right at the clamp the FE stress is singular (corner of a fully
    # fixed face) and grows with mesh refinement, so it is not a meaningful design value.
    # Instead read the FE stress on a section ~1 h from the clamp, where the local disturbance
    # has decayed (Saint-Venant), and project it to x = 0 using the moment shape:
    # tip load M ~ (L - x), uniform load M ~ (L - x)^2.
    top = np.isclose(xyz[:, 1], h / 2, atol=tol)
    xs_top = np.unique(np.round(xyz[top, 0], 9))
    x1 = float(xs_top[np.argmin(np.abs(xs_top - min(h, 0.4 * L)))])
    s1 = float(np.abs(S[top & np.isclose(xyz[:, 0], x1, atol=tol), 0]).mean())
    power = 1 if inp.load_case == LoadCase.tip_point else 2
    sigma_root = s1 * (L / (L - x1)) ** power
    vm_max = float(vm.max())
    vm_max_at = xyz[int(vm.argmax())].tolist()

    # Deflection curve along the neutral axis (y=0), averaged across the width.
    na = np.isclose(xyz[:, 1], 0.0, atol=tol)
    xs = np.unique(np.round(xyz[na, 0], 9))
    curve_fe = [(float(x), -float(U[na & np.isclose(xyz[:, 0], x, atol=tol), 1].mean())) for x in xs]
    E = inp.E_GPa * 1e3
    I = ref["section"]["I_vertical"]
    q = inp.load_value
    def v_eb(x):
        if inp.load_case == LoadCase.tip_point:
            return q * x ** 2 * (3 * L - x) / (6 * E * I)
        return q * x ** 2 * (6 * L ** 2 - 4 * L * x + x ** 2) / (24 * E * I)
    curve_an = [(float(x), v_eb(x)) for x in np.linspace(0, L, 41)]

    # Equilibrium check: support reaction must balance the applied load.
    # CalculiX reports reactions from internal forces only, so the share of a pressure load
    # that lands directly on the clamped nodes (1/6 of the first element's load for
    # quadratic faces) is added back before comparing with the applied total.
    applied = q * (L if inp.load_case == LoadCase.uniform else 1.0)
    direct = applied / (6 * mesh.nx) if inp.load_case == LoadCase.uniform else 0.0
    reaction = (dat["reaction_total"][1] + direct) if dat["reaction_total"] else float("nan")
    if not math.isfinite(reaction) or abs(reaction - applied) > 0.01 * abs(applied):
        raise ResultsInvalid(
            f"Equilibrium check failed: support reaction {reaction:.4g} N does not balance the "
            f"applied load {applied:.4g} N. The solution cannot be trusted.")
    warnings = inp.warnings()
    if tip_defl > L / 20:
        warnings.append(
            f"Tip deflection is {tip_defl / L * 100:.1f}% of the span. Linear (small-deflection) "
            "analysis becomes inaccurate above roughly 5%; a geometrically nonlinear run is needed.")

    # Modes
    modes = []
    vert_k = lat_k = 0
    for m in dat["modes"]:
        kind = _classify_mode(m.participation, b, h)
        an = None
        if kind == "vertical bending" and vert_k < 3:
            an = ref["freq_vertical_hz"][vert_k]; vert_k += 1
        elif kind == "lateral bending" and lat_k < 3:
            an = ref["freq_lateral_hz"][lat_k]; lat_k += 1
        modes.append({"mode": m.number, "frequency_hz": m.frequency_hz, "kind": kind,
                      "analytic_hz": an, "diff_pct": _pct(m.frequency_hz, an) if an else None})

    # Surface for 3D view
    used, tris = surface_triangles(mesh)
    index = {n: k for k, n in enumerate(used)}
    pos = {n: k for k, n in enumerate(ids.tolist())}
    surf = {
        "x": [mesh.nodes[n][0] for n in used], "y": [mesh.nodes[n][1] for n in used],
        "z": [mesh.nodes[n][2] for n in used],
        "ux": [float(U[pos[n], 0]) for n in used], "uy": [float(U[pos[n], 1]) for n in used],
        "uz": [float(U[pos[n], 2]) for n in used],
        "vm": [float(vm[pos[n]]) for n in used], "sxx": [float(S[pos[n], 0]) for n in used],
        "i": [index[t[0]] for t in tris], "j": [index[t[1]] for t in tris], "k": [index[t[2]] for t in tris],
        "modes": [],
    }
    for m in modes:
        blk = frd.get("DISP", "modal", m["mode"])
        if blk:
            surf["modes"].append({"mode": m["mode"], "frequency_hz": m["frequency_hz"], "kind": m["kind"],
                                  "ux": [blk.data[n][0] for n in used], "uy": [blk.data[n][1] for n in used],
                                  "uz": [blk.data[n][2] for n in used]})

    fe_sf = inp.yield_MPa / sigma_root
    first_vert = next((m for m in modes if m["kind"] == "vertical bending"), None)
    def check(quantity, fe, an, method, tol_pct, note=""):
        diff = _pct(fe, an)
        status = "info" if tol_pct is None else ("pass" if abs(diff) <= tol_pct else "deviates")
        return {"quantity": quantity, "fe": fe, "analytic": an, "method": method,
                "diff_pct": diff, "tolerance_pct": tol_pct, "status": status, "note": note}

    checks = [
        check("Tip deflection (mm)", tip_defl, ref["tip_deflection_timoshenko_mm"],
              "Timoshenko beam (bending + shear)", 2.0,
              "Primary check. FE is slightly stiffer because the clamp also blocks warping."),
        check("Tip deflection (mm)", tip_defl, ref["tip_deflection_eb_mm"],
              f"Euler-Bernoulli {ref['deflection_formula']}", None,
              "Ignores shear deformation, so it underestimates deflection of deep beams."),
        check("Bending stress at mid-span (MPa)", sigma_mid, ref["sigma_mid_MPa"],
              "σ = M·c / I", 2.0, "Top fibre at x = L/2, far from clamp and load."),
        check("Root bending stress (MPa)", sigma_root, ref["sigma_root_MPa"],
              "σ = M·c / I", 2.0, "FE value extrapolated from sections ≥ 1 h from the clamp."),
        check("Support reaction (N)", reaction, applied, "Static equilibrium ΣF = 0", 0.1,
              "Sum of clamp reactions must equal the applied load."),
    ]
    seen = set()
    for m in modes:
        if m["analytic_hz"]:
            first = m["kind"] not in seen
            seen.add(m["kind"])
            checks.append(check(
                f"Mode {m['mode']} frequency (Hz), {m['kind']}", m["frequency_hz"], m["analytic_hz"],
                "f = (βL)²/(2πL²)·√(EI/ρA)", 2.0 if first else None,
                "" if first else "Higher mode: Euler-Bernoulli overestimates it (no shear / rotary inertia)."))

    summary = {
        "tip_deflection_mm": tip_defl,
        "tip_deflection_analytic_mm": ref["tip_deflection_timoshenko_mm"],
        "sigma_root_MPa": sigma_root,
        "sigma_root_analytic_MPa": ref["sigma_root_MPa"],
        "von_mises_peak_MPa": vm_max,
        "safety_factor": fe_sf,
        "f1_hz": modes[0]["frequency_hz"] if modes else None,
        "f1_kind": modes[0]["kind"] if modes else None,
        "f_vertical_hz": first_vert["frequency_hz"] if first_vert else None,
        "deflection_ratio": L / tip_defl if tip_defl else None,
        "mass_kg": inp.rho_kg_m3 * (L * b * h) * 1e-9,
        "verdict": "yield" if fe_sf < 1 else ("marginal" if fe_sf < 1.5 else "ok"),
    }
    return {"summary": summary, "checks": checks, "modes": modes, "analytic": ref,
            "curve_fe": curve_fe, "curve_analytic": curve_an, "surface": surf,
            "von_mises_peak_at": vm_max_at, "warnings": warnings}
