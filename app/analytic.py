"""Closed-form beam theory used to verify the finite element results.

Euler-Bernoulli: plane sections remain plane and normal to the axis (no shear strain).
Timoshenko correction: adds shear deflection with shear coefficient
kappa = 10(1+nu)/(12+11nu) for a rectangular section (Cowper, 1966).
"""

from __future__ import annotations

import math

from .model import BeamInput, LoadCase

# Roots of cos(bL)cosh(bL) = -1 for the first two cantilever bending modes.
BETA_L = [1.875104, 4.694091, 7.854757]


def section(inp: BeamInput) -> dict:
    b, h = inp.width_mm, inp.height_mm
    return {
        "A": b * h,
        "I_vertical": b * h ** 3 / 12,   # bending in the load plane (about z)
        "I_lateral": h * b ** 3 / 12,    # sideways bending (about y)
        "c": h / 2,
    }


def solve(inp: BeamInput) -> dict:
    E = inp.E_GPa * 1e3                         # MPa
    G = E / (2 * (1 + inp.nu))
    rho = inp.rho_kg_m3 * 1e-12                 # tonne/mm^3
    L = inp.length_mm
    s = section(inp)
    A, I, c = s["A"], s["I_vertical"], s["c"]
    kappa = 10 * (1 + inp.nu) / (12 + 11 * inp.nu)
    q = inp.load_value

    if inp.load_case == LoadCase.tip_point:
        d_eb = q * L ** 3 / (3 * E * I)
        d_shear = q * L / (kappa * G * A)
        m_root = q * L
        m_mid = q * L / 2
        d_formula = "δ = P·L³ / (3·E·I)"
    else:
        d_eb = q * L ** 4 / (8 * E * I)
        d_shear = q * L ** 2 / (2 * kappa * G * A)
        m_root = q * L ** 2 / 2
        m_mid = q * (L / 2) ** 2 / 2
        d_formula = "δ = w·L⁴ / (8·E·I)"

    m_per_len = rho * A

    def freq(k: int, I_: float) -> float:
        return BETA_L[k] ** 2 / (2 * math.pi * L ** 2) * math.sqrt(E * I_ / m_per_len)

    sigma_root = abs(m_root) * c / I
    return {
        "tip_deflection_eb_mm": d_eb,
        "tip_deflection_timoshenko_mm": d_eb + d_shear,
        "deflection_formula": d_formula,
        "sigma_root_MPa": sigma_root,
        "sigma_mid_MPa": abs(m_mid) * c / I,
        "root_moment_Nmm": m_root,
        "reaction_N": q * (L if inp.load_case == LoadCase.uniform else 1.0),
        "safety_factor": inp.yield_MPa / sigma_root,
        "freq_vertical_hz": [freq(k, s["I_vertical"]) for k in range(3)],
        "freq_lateral_hz": [freq(k, s["I_lateral"]) for k in range(3)],
        "section": s,
        "kappa": kappa,
        "G_MPa": G,
    }
