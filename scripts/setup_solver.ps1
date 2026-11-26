# Downloads the official CalculiX 2.24 Windows build and installs the statically linked solver
# (ccx_i4_static.exe: SPOOLES/PaStiX solvers, no Intel MKL dependency) as solver/bin/ccx.exe.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$bin = Join-Path $root "solver\bin"
$url = "https://www.dhondt.de/calculix_2.24_4win.zip"
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("ccx_" + [guid]::NewGuid().ToString("N"))

New-Item -ItemType Directory -Force $bin, $tmp | Out-Null
Write-Host "Downloading $url (~45 MB)..."
Invoke-WebRequest -Uri $url -OutFile "$tmp\ccx.zip" -UseBasicParsing
Expand-Archive "$tmp\ccx.zip" -DestinationPath $tmp
Copy-Item "$tmp\calculix_2.24_4win\ccx_i4_static.exe" "$bin\ccx.exe" -Force
Copy-Item "$tmp\calculix_2.24_4win\README_Install" "$bin\README_Install" -Force
Remove-Item -Recurse -Force $tmp
& "$bin\ccx.exe" -v
Write-Host "CalculiX installed at $bin\ccx.exe"
