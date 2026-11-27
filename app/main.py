"""HTTP API + static web UI.

Run:  .venv\\Scripts\\python -m uvicorn app.main:app --port 8004
"""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

import json

from . import explain as ai
from .model import MATERIALS, BeamInput
from .runner import ROOT, SolverNotFound, find_ccx, solver_version
from .service import RunStore

app = FastAPI(title="Beam FEA - CalculiX integration")
store = RunStore()
WEB = ROOT / "web"
DIST = WEB / "dist"  # React UI built from frontend/ (npm run build)
DOWNLOADABLE = {"beam.inp", "beam.dat", "beam.frd", "ccx.log", "input.json"}

FIELD_LABELS = {
    "length_mm": "Length", "width_mm": "Width", "height_mm": "Height", "E_GPa": "Young's modulus",
    "nu": "Poisson's ratio", "rho_kg_m3": "Density", "yield_MPa": "Yield strength",
    "load_value": "Load", "name": "Run name",
}


@app.middleware("http")
async def no_cache_static(request: Request, call_next):
    # Always revalidate UI files so a browser never runs a stale app.js after an update.
    response = await call_next(request)
    if request.url.path in ("/", "/legacy") or request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-cache"
    return response


@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, exc: RequestValidationError):
    """Turn pydantic errors into short messages the UI can attach to form fields."""
    errors = []
    for e in exc.errors():
        loc = [p for p in e["loc"] if p != "body"]
        field = str(loc[0]) if loc else None
        msg = e["msg"].removeprefix("Value error, ")
        label = FIELD_LABELS.get(field or "", field)
        errors.append({"field": field, "message": f"{label}: {msg}" if field else msg})
    return JSONResponse(status_code=422, content={"errors": errors})


@app.get("/api/health")
def health():
    try:
        path = find_ccx()
        return {"solver_found": True, "solver": "CalculiX ccx", "version": solver_version(), "path": path.name,
                "ai": ai.available()}
    except SolverNotFound as e:
        return {"solver_found": False, "message": str(e), "ai": ai.available()}


@app.get("/api/materials")
def materials():
    return MATERIALS


@app.get("/api/defaults")
def defaults():
    return BeamInput().model_dump(mode="json")


@app.post("/api/runs", status_code=202)
def create_run(inp: BeamInput):
    return store.submit(inp)


@app.get("/api/runs")
def list_runs():
    return store.list()


@app.get("/api/runs/{run_id}")
def get_run(run_id: str):
    st = store.status(run_id)
    if st is None:
        raise HTTPException(404, "Run not found")
    return st


@app.get("/api/runs/{run_id}/result")
def get_result(run_id: str):
    res = store.result(run_id)
    if res is None:
        raise HTTPException(404, "No result for this run (still running or failed)")
    return res


@app.post("/api/runs/{run_id}/explain")
def explain_run(run_id: str, refresh: bool = False):
    """Plain-language explanation by Claude, cached as explain.json next to the solver files."""
    st, res = store.status(run_id), store.result(run_id)
    if st is None or res is None:
        raise HTTPException(404, "No result for this run (still running or failed)")
    cache = store.run_dir(run_id) / "explain.json"
    if cache.is_file() and not refresh:
        return json.loads(cache.read_text(encoding="utf-8"))
    try:
        out = ai.explain(st, res)
    except ai.AIUnavailable as e:
        raise HTTPException(503, str(e))
    except Exception as e:  # network, auth, rate limit: the solver result is unaffected
        reason = {"AuthenticationError": "the API key was rejected",
                  "PermissionDeniedError": "the API key has no access to this model",
                  "RateLimitError": "too many requests, wait a minute",
                  "APIConnectionError": "no connection to the AI service",
                  "APITimeoutError": "the AI service timed out"}.get(type(e).__name__, type(e).__name__)
        raise HTTPException(502, f"The AI explanation failed: {reason}. The analysis itself is fine.")
    cache.write_text(json.dumps(out, indent=2), encoding="utf-8")
    return out


@app.post("/api/runs/{run_id}/cancel")
def cancel_run(run_id: str):
    if not store.cancel(run_id):
        raise HTTPException(409, "Run is not active")
    return {"ok": True}


@app.delete("/api/runs/{run_id}")
def delete_run(run_id: str):
    if not store.delete(run_id):
        raise HTTPException(404, "Run not found")
    return {"ok": True}


@app.get("/api/runs/{run_id}/files/{name}")
def get_file(run_id: str, name: str):
    if name not in DOWNLOADABLE:
        raise HTTPException(404, "File not available")
    try:
        f = store.run_dir(run_id) / name
    except ValueError:
        raise HTTPException(400, "Bad run id")
    if not f.is_file():
        raise HTTPException(404, "File not found")
    return FileResponse(f, media_type="text/plain", filename=name)


@app.get("/")
def index():
    # Serve the React build when present; fall back to the original vanilla UI.
    built = DIST / "index.html"
    return FileResponse(built if built.is_file() else WEB / "index.html")


@app.get("/legacy")
def legacy_index():
    return FileResponse(WEB / "index.html")


if (DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")  # hashed, cache-safe
app.mount("/static", StaticFiles(directory=WEB), name="static")
