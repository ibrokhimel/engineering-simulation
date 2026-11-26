"""User-facing problem definition: a 3D cantilever beam with a rectangular section.

All user inputs are in "engineering" units (mm, GPa, kg/m^3, N, MPa).
Internally the solver deck uses the consistent mm-N-tonne-s system:
length mm, force N, stress MPa (N/mm^2), density tonne/mm^3, time s, so
frequencies come out in Hz.
"""

from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field, model_validator


class LoadCase(str, Enum):
    tip_point = "tip_point"    # concentrated load P at the free end (N)
    uniform = "uniform"        # uniformly distributed load w along the span (N/mm)


class Support(str, Enum):
    clamped = "clamped"        # all DOFs fixed at x = 0
    none = "none"              # no supports: intentionally unstable, used to demo failure handling


class MeshDensity(str, Enum):
    coarse = "coarse"
    medium = "medium"
    fine = "fine"


# Built-in material presets (typical handbook values, not certified data).
MATERIALS: dict[str, dict] = {
    "steel_s355": {"label": "Structural steel S355", "E_GPa": 210.0, "nu": 0.30, "rho": 7850.0, "yield_MPa": 355.0},
    "aluminium_6061": {"label": "Aluminium 6061-T6", "E_GPa": 68.9, "nu": 0.33, "rho": 2700.0, "yield_MPa": 276.0},
    "titanium_ti6al4v": {"label": "Titanium Ti-6Al-4V", "E_GPa": 113.8, "nu": 0.34, "rho": 4430.0, "yield_MPa": 880.0},
    "timber_c24": {"label": "Timber C24 (isotropic approx.)", "E_GPa": 11.0, "nu": 0.30, "rho": 420.0, "yield_MPa": 24.0},
}


class BeamInput(BaseModel):
    """One analysis case. Bounds reject physically meaningless or unsolvable inputs."""

    name: str = Field("Run", max_length=60, description="Label shown in the run history")

    # Geometry (mm)
    length_mm: float = Field(1000.0, gt=0, le=20000, description="Span L")
    width_mm: float = Field(50.0, gt=0, le=2000, description="Section width b (z direction)")
    height_mm: float = Field(100.0, gt=0, le=2000, description="Section height h (y direction, load direction)")

    # Material
    material: str = Field("steel_s355", description="Preset key or 'custom'")
    E_GPa: float = Field(210.0, gt=0, le=1500, description="Young's modulus")
    nu: float = Field(0.30, ge=0.0, lt=0.5, description="Poisson's ratio")
    rho_kg_m3: float = Field(7850.0, gt=0, le=25000, description="Density")
    yield_MPa: float = Field(355.0, gt=0, le=5000, description="Yield strength (for safety factor)")

    # Load
    load_case: LoadCase = LoadCase.tip_point
    load_value: float = Field(1000.0, description="P in N (tip) or w in N/mm (uniform); positive = downward (-y)")

    # Discretisation / advanced
    mesh: MeshDensity = MeshDensity.medium
    support: Support = Support.clamped

    @model_validator(mode="after")
    def _check(self) -> "BeamInput":
        if self.load_value == 0:
            raise ValueError("Load must be non-zero.")
        if abs(self.load_value) > 1e9:
            raise ValueError("Load magnitude is unrealistically large (> 1e9).")
        slender = self.length_mm / max(self.width_mm, self.height_mm)
        if slender < 1.0:
            raise ValueError(
                "Length must be at least as large as the largest cross-section dimension; "
                "this is a block, not a beam."
            )
        aspect = max(self.width_mm, self.height_mm) / min(self.width_mm, self.height_mm)
        if aspect > 50:
            raise ValueError("Cross-section aspect ratio b/h above 50 is a plate/shell, not a beam.")
        return self

    def warnings(self) -> list[str]:
        """Non-blocking notes about the validity of the analytical comparison."""
        out = []
        slender = self.length_mm / self.height_mm
        if slender < 5:
            out.append(
                f"L/h = {slender:.1f} < 5: short, deep beam. Euler-Bernoulli theory ignores shear "
                "deformation, so expect the FE result to deviate noticeably (Timoshenko value is closer)."
            )
        return out


# Elements per direction (along length, through height, through width).
def mesh_divisions(inp: BeamInput) -> tuple[int, int, int]:
    per_h = {"coarse": 2, "medium": 4, "fine": 6}[inp.mesh.value]
    # Keep elements roughly cubic along the length, within sensible limits.
    elem_size = inp.height_mm / per_h
    nx = int(round(inp.length_mm / elem_size))
    nx = max(4, min(nx, {"coarse": 30, "medium": 60, "fine": 100}[inp.mesh.value]))
    nz = max(1, int(round(inp.width_mm / elem_size)))
    nz = min(nz, per_h * 3)
    return nx, per_h, max(nz, 2 if inp.mesh.value != "coarse" else 1)
