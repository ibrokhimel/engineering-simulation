"""Integration tests: run the real CalculiX solver and verify against beam theory."""

import time

import pytest
from fastapi.testclient import TestClient

from app.model import BeamInput
from app.runner import SolverNotFound, find_ccx
from app.service import RunStore

try:
    find_ccx()
    HAVE_CCX = True
except SolverNotFound:
    HAVE_CCX = False

needs_ccx = pytest.mark.skipif(not HAVE_CCX, reason="CalculiX not installed (run scripts/setup_solver.ps1)")


@pytest.fixture
def store(tmp_path):
    return RunStore(tmp_path / "runs")


def run_and_wait(store, inp, timeout=120):
    st = store.submit(inp)
    t0 = time.time()
    while store.status(st["id"])["state"] == "running":
        assert time.time() - t0 < timeout
        time.sleep(0.1)
    return store.status(st["id"]), store.result(st["id"])


@needs_ccx
@pytest.mark.parametrize("kw", [
    {},                                                   # steel, 1 kN tip load
    {"load_case": "uniform", "load_value": 5},            # steel, 5 N/mm uniform
    {"material": "aluminium_6061", "E_GPa": 68.9, "nu": 0.33, "rho_kg_m3": 2700, "yield_MPa": 276},
    {"length_mm": 2000, "width_mm": 80, "height_mm": 40, "load_value": 200, "mesh": "fine"},
])
def test_fe_matches_beam_theory(store, kw):
    st, res = run_and_wait(store, BeamInput(**kw))
    assert st["state"] == "done", st
    failed = [c for c in res["checks"] if c["status"] == "deviates"]
    assert not failed, failed
    # The primary checks must exist and pass
    statuses = {c["quantity"]: c["status"] for c in res["checks"] if c["tolerance_pct"] is not None}
    assert statuses["Tip deflection (mm)"] == "pass"
    assert statuses["Support reaction (N)"] == "pass"


@needs_ccx
def test_two_conditions_scale_correctly(store):
    """Doubling the load doubles deflection (linearity); a 3x softer material deflects 3x more."""
    _, a = run_and_wait(store, BeamInput(load_value=1000))
    _, b = run_and_wait(store, BeamInput(load_value=2000))
    _, c = run_and_wait(store, BeamInput(E_GPa=70))
    da, db, dc = (r["summary"]["tip_deflection_mm"] for r in (a, b, c))
    assert db / da == pytest.approx(2.0, rel=1e-6)
    assert dc / da == pytest.approx(3.0, rel=1e-3)


@needs_ccx
def test_unsupported_model_is_reported_as_failure(store):
    st, res = run_and_wait(store, BeamInput(support="none", mesh="coarse"))
    assert st["state"] == "failed"
    assert st["error_kind"] == "invalid_results"
    assert res is None


@needs_ccx
def test_cancel_stops_run(store):
    st = store.submit(BeamInput(mesh="fine", length_mm=20000, height_mm=400, width_mm=400))
    time.sleep(0.3)
    store.cancel(st["id"])
    t0 = time.time()
    while store.status(st["id"])["state"] == "running":
        assert time.time() - t0 < 30
        time.sleep(0.1)
    assert store.status(st["id"])["state"] in ("cancelled", "done")


def test_api_validation_messages():
    from app.main import app
    client = TestClient(app)
    r = client.post("/api/runs", json={"length_mm": -1, "nu": 0.7})
    assert r.status_code == 422
    fields = {e["field"] for e in r.json()["errors"]}
    assert fields == {"length_mm", "nu"}


def test_api_file_access_is_restricted():
    from app.main import app
    client = TestClient(app)
    assert client.get("/api/runs/x/files/secret.txt").status_code == 404
    assert client.get("/api/runs/..%2F..%2Fapp/files/beam.inp").status_code in (400, 404)
