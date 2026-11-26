"""Fast unit tests: no solver needed."""

import math

import pytest
from pydantic import ValidationError

from app import analytic
from app.mesh import build_mesh, surface_triangles, tip_face_consistent_loads
from app.model import BeamInput, mesh_divisions
from app.results_parser import _floats_fixed


def test_analytic_tip_load_hand_calc():
    # Hand calculation: P=1000 N, L=1000 mm, b=50, h=100, E=210 GPa
    # I = 50*100^3/12 = 4.1667e6 mm^4 ; delta = P L^3 / 3EI = 0.38095 mm ; sigma = PL c / I = 12 MPa
    r = analytic.solve(BeamInput())
    assert r["tip_deflection_eb_mm"] == pytest.approx(0.380952, rel=1e-5)
    assert r["sigma_root_MPa"] == pytest.approx(12.0, rel=1e-9)
    # f1 about the weak axis: 1.8751^2/(2 pi L^2) * sqrt(E I / rho A) = 41.78 Hz
    assert r["freq_lateral_hz"][0] == pytest.approx(41.776, rel=1e-3)


def test_analytic_uniform_load_hand_calc():
    # w = 5 N/mm: delta = w L^4 / 8EI = 0.71429 mm ; sigma_root = (w L^2 / 2) c / I = 30 MPa
    r = analytic.solve(BeamInput(load_case="uniform", load_value=5))
    assert r["tip_deflection_eb_mm"] == pytest.approx(0.714286, rel=1e-5)
    assert r["sigma_root_MPa"] == pytest.approx(30.0, rel=1e-9)


@pytest.mark.parametrize("bad", [
    {"length_mm": 0}, {"length_mm": -10}, {"nu": 0.5}, {"nu": -0.1}, {"E_GPa": 0},
    {"load_value": 0}, {"length_mm": 50, "height_mm": 100},       # block, not a beam
    {"width_mm": 1, "height_mm": 100},                              # aspect ratio > 50
])
def test_invalid_inputs_rejected(bad):
    with pytest.raises(ValidationError):
        BeamInput(**bad)


def test_short_beam_warns():
    assert BeamInput(length_mm=300).warnings()
    assert not BeamInput().warnings()


def test_mesh_counts_and_element_orientation():
    nx, ny, nz = 6, 2, 2
    m = build_mesh(600, 100, 50, nx, ny, nz)
    assert len(m.elements) == nx * ny * nz
    # 20-node brick mesh node count: corner grid + edge mid-nodes
    corners = (nx + 1) * (ny + 1) * (nz + 1)
    mids = nx * (ny + 1) * (nz + 1) + (nx + 1) * ny * (nz + 1) + (nx + 1) * (ny + 1) * nz
    assert len(m.nodes) == corners + mids
    # Positive orientation: (n2-n1) x (n4-n1) . (n5-n1) > 0 for every element
    for conn in m.elements.values():
        p = [m.nodes[n] for n in conn]
        a = [p[1][i] - p[0][i] for i in range(3)]
        b = [p[3][i] - p[0][i] for i in range(3)]
        c = [p[4][i] - p[0][i] for i in range(3)]
        cross = (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
        assert sum(cross[i] * c[i] for i in range(3)) > 0
        assert len(set(conn)) == 20


def test_consistent_tip_load_sums_to_total():
    m = build_mesh(600, 100, 50, 6, 4, 2)
    loads = tip_face_consistent_loads(m, -1234.5)
    assert sum(loads.values()) == pytest.approx(-1234.5)
    assert all(math.isclose(m.nodes[n][0], 600) for n in loads)


def test_surface_covers_full_area():
    L, h, b = 600.0, 100.0, 50.0
    m = build_mesh(L, h, b, 6, 2, 2)
    _, tris = surface_triangles(m)
    area = 0.0
    for t in tris:
        p = [m.nodes[n] for n in t]
        u = [p[1][i] - p[0][i] for i in range(3)]
        v = [p[2][i] - p[0][i] for i in range(3)]
        cx = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        area += 0.5 * math.sqrt(sum(c * c for c in cx))
    assert area == pytest.approx(2 * (L * h + L * b + h * b))


def test_mesh_divisions_bounds():
    for mesh in ("coarse", "medium", "fine"):
        nx, ny, nz = mesh_divisions(BeamInput(mesh=mesh, length_mm=20000, height_mm=10))
        assert nx <= 100 and ny <= 6 and nz <= 18


def test_fixed_width_float_parser_handles_touching_values():
    assert _floats_fixed("-1.22699E+01-3.84536E+00 3.17515E-01") == [-12.2699, -3.84536, 0.317515]
