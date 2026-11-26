"""Parsers for CalculiX output files.

.frd : ASCII result file (node coordinates + nodal result blocks such as DISP and STRESS).
.dat : printed tables requested with *NODE PRINT, plus the eigenvalue and participation
       factor tables of a *FREQUENCY step.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path


@dataclass
class ResultBlock:
    name: str                  # DISP, STRESS, ...
    components: int
    step_kind: str             # "static" or "modal"
    value: float               # time for static, frequency (Hz) for modal
    mode: int | None
    data: dict[int, list[float]] = field(default_factory=dict)


@dataclass
class FrdResult:
    nodes: dict[int, tuple[float, float, float]]
    blocks: list[ResultBlock]

    def get(self, name: str, step_kind: str = "static", mode: int | None = None) -> ResultBlock | None:
        for b in self.blocks:
            if b.name == name and b.step_kind == step_kind and (mode is None or b.mode == mode):
                return b
        return None


def _floats_fixed(s: str, width: int = 12) -> list[float]:
    # Values are written in fixed 12-character fields and may touch each other
    # (e.g. "1.0E+00-2.0E+00"), so split by width, not by whitespace.
    return [float(s[i:i + width]) for i in range(0, len(s.rstrip()), width) if s[i:i + width].strip()]


def parse_frd(path: Path) -> FrdResult:
    nodes: dict[int, tuple[float, float, float]] = {}
    blocks: list[ResultBlock] = []
    section = None
    current: ResultBlock | None = None
    pending_mode: int | None = None
    pending_kind, pending_value = "static", 0.0

    with open(path, "r", errors="replace") as f:
        for line in f:
            key = line[:6]
            if line.startswith("    2C"):
                section = "nodes"
                continue
            if line.startswith("    3C"):
                section = "elements"
                continue
            if line.startswith("    1PMODE"):
                pending_mode = int(line.split()[1])
                continue
            if line.startswith("  100C"):
                section = "result_header"
                pending_kind = "modal" if "MODAL" in line else "static"
                pending_value = float(line[12:25])
                if pending_kind == "static":
                    pending_mode = None
                continue
            if key.startswith(" -4"):
                parts = line.split()
                current = ResultBlock(parts[1], int(parts[2]), pending_kind, pending_value, pending_mode)
                blocks.append(current)
                section = "results"
                continue
            if key.startswith(" -3"):
                section, current = None, None
                continue
            if not line.startswith(" -1"):
                continue
            if section == "nodes":
                nid = int(line[3:13])
                x, y, z = _floats_fixed(line[13:])[:3]
                nodes[nid] = (x, y, z)
            elif section == "results" and current is not None:
                nid = int(line[3:13])
                current.data[nid] = _floats_fixed(line[13:])
    if not nodes:
        raise ValueError("Result file contains no nodes; the solver output is incomplete.")
    return FrdResult(nodes, blocks)


@dataclass
class Mode:
    number: int
    frequency_hz: float
    participation: list[float]     # X, Y, Z, RX, RY, RZ
    kind: str = "unknown"


def parse_dat(path: Path) -> dict:
    text = path.read_text(errors="replace")
    out: dict = {"tip_displacements": {}, "reaction_total": None, "modes": []}

    m = re.search(r"displacements \(vx,vy,vz\) for set TIP.*?\n\n(.*?)\n\n", text, re.S)
    if m:
        for ln in m.group(1).strip().splitlines():
            p = ln.split()
            out["tip_displacements"][int(p[0])] = [float(v) for v in p[1:4]]

    m = re.search(r"total force \(fx,fy,fz\) for set FIXED.*?\n\n\s*(\S+)\s+(\S+)\s+(\S+)", text, re.S)
    if m:
        out["reaction_total"] = [float(m.group(i)) for i in (1, 2, 3)]

    m = re.search(r"E I G E N V A L U E   O U T P U T.*?\(RAD/TIME\)\s*\n\n(.*?)\n\n", text, re.S)
    freqs = {}
    if m:
        for ln in m.group(1).strip().splitlines():
            p = ln.split()
            freqs[int(p[0])] = float(p[3])
    m = re.search(r"P A R T I C I P A T I O N   F A C T O R S.*?Z-ROTATION\s*\n\n(.*?)\n\n", text, re.S)
    parts = {}
    if m:
        for ln in m.group(1).strip().splitlines():
            p = ln.split()
            parts[int(p[0])] = [float(v) for v in p[1:7]]
    out["modes"] = [Mode(n, f, parts.get(n, [0.0] * 6)) for n, f in sorted(freqs.items())]
    return out
