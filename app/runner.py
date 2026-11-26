"""Locates and executes the CalculiX solver (ccx) as a subprocess."""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import threading
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_TIMEOUT_S = 120


class SolverNotFound(RuntimeError):
    pass


class SolverFailed(RuntimeError):
    def __init__(self, message: str, log: str = ""):
        super().__init__(message)
        self.log = log


class SolverCancelled(RuntimeError):
    pass


def find_ccx() -> Path:
    """Order: CCX_PATH env var, bundled solver/bin/ccx.exe, then ccx on PATH."""
    candidates = []
    if os.environ.get("CCX_PATH"):
        candidates.append(Path(os.environ["CCX_PATH"]))
    candidates += [ROOT / "solver" / "bin" / "ccx.exe", ROOT / "solver" / "bin" / "ccx"]
    for c in candidates:
        if c.is_file():
            return c
    for name in ("ccx", "ccx_2.24", "ccx.exe"):
        p = shutil.which(name)
        if p:
            return Path(p)
    raise SolverNotFound(
        "CalculiX solver (ccx) not found. Run scripts/setup_solver.ps1 or set CCX_PATH."
    )


def solver_version() -> str:
    out = subprocess.run([str(find_ccx()), "-v"], capture_output=True, text=True, timeout=20)
    m = re.search(r"Version\s+([\w.]+)", out.stdout + out.stderr)
    return m.group(1) if m else "unknown"


@dataclass
class SolverRun:
    log: str
    returncode: int
    elapsed_s: float


def run_ccx(workdir: Path, jobname: str, cancel: threading.Event | None = None,
            timeout_s: int = DEFAULT_TIMEOUT_S, threads: int = 2) -> SolverRun:
    import time

    ccx = find_ccx()
    env = os.environ.copy()
    env["OMP_NUM_THREADS"] = str(threads)
    env["CCX_NPROC_EQUATION_SOLVER"] = str(threads)
    t0 = time.perf_counter()
    log_path = workdir / "ccx.log"
    with open(log_path, "w", encoding="utf-8", errors="replace") as log_f:
        proc = subprocess.Popen(
            [str(ccx), "-i", jobname], cwd=workdir, stdout=log_f, stderr=subprocess.STDOUT,
            env=env, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        while True:
            try:
                proc.wait(timeout=0.2)
                break
            except subprocess.TimeoutExpired:
                if cancel is not None and cancel.is_set():
                    proc.kill(); proc.wait()
                    raise SolverCancelled("Run cancelled by user.")
                if time.perf_counter() - t0 > timeout_s:
                    proc.kill(); proc.wait()
                    raise SolverFailed(f"Solver exceeded the {timeout_s} s time limit and was stopped.",
                                       log_path.read_text(errors="replace"))
    elapsed = time.perf_counter() - t0
    log = log_path.read_text(errors="replace")

    # ccx does not always set a non-zero exit code on input errors, so inspect the log too.
    errors = [ln.strip() for ln in log.splitlines() if "*ERROR" in ln.upper()]
    if proc.returncode != 0 or errors:
        msg = errors[0] if errors else f"Solver exited with code {proc.returncode}."
        raise SolverFailed(msg, log)
    if not (workdir / f"{jobname}.frd").is_file():
        raise SolverFailed("Solver finished but produced no result file (.frd).", log)
    return SolverRun(log=log, returncode=proc.returncode, elapsed_s=elapsed)
