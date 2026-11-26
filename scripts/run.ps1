# Starts the web app at http://localhost:8004
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
if (-not (Test-Path ".venv")) {
  python -m venv .venv
  .\.venv\Scripts\python -m pip install -r requirements.txt
}
if (-not (Test-Path "solver\bin\ccx.exe")) { & "$PSScriptRoot\setup_solver.ps1" }
Start-Process "http://localhost:8004"
.\.venv\Scripts\python -m uvicorn app.main:app --port 8004
