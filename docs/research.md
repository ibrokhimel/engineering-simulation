# Research notes: choosing and driving an engineering solver

## 1. Candidate software

| Tool | Domain | Licence | How it can be driven | Verdict |
|---|---|---|---|---|
| **CalculiX (ccx 2.24)** | Structural FEA (static, modal, buckling, thermal, nonlinear) | GPL, free | Plain-text Abaqus-style input deck (`.inp`) → command-line solver → text results (`.frd`, `.dat`) | **Chosen** |
| Code_Aster | Structural / multiphysics FEA | GPL | Python command files, `run_aster`; on Windows it ships mainly inside Salome-Meca | Strong, but heavy to install on Windows and slow to learn in 5 days |
| Elmer FEM | Multiphysics FEA | GPL | `.sif` text deck + `ElmerSolver` CLI | Good, but needs an external mesher (ElmerGrid/Gmsh) |
| OpenFOAM | CFD | GPL | Text dictionaries + CLI utilities | Linux-first (WSL or Docker on Windows); a CFD case is hard to verify by hand |
| OpenSees / PyNite | Frame/structural analysis | BSD / MIT | Python/Tcl API | These are libraries rather than standalone simulation software; 1D beam elements make the verification trivial |
| Ansys / Abaqus | Commercial FEA | Paid | PyAnsys (gRPC) / Abaqus Python scripting | Licence not available |

**Why CalculiX:**
- It is real, widely used FEA software, and its developers ship official Windows binaries.
- Its input format is the industry-standard Abaqus keyword syntax.
- It is fully scriptable through text files and a CLI, so the integration is transparent: every input and output can be opened and inspected.
- One run can do both a static analysis and a modal analysis.
- Results can be checked against classical beam theory.

## 2. Ways to interact with CalculiX that were investigated

1. **File-based batch execution (used).** Write `job.inp`, then run `ccx -i job`. The solver writes:
   - `job.dat`, a printed table of the requested quantities;
   - `job.frd`, the full nodal result file in fixed-width ASCII;
   - `job.sta` and `job.cvg`, the step status and convergence history.

   This is the same mechanism GUI front ends such as PrePoMax, FreeCAD FEM and CalculiX GraphiX use.
2. **CalculiX GraphiX (cgx).** It is an interactive pre- and post-processor with its own command language (`.fbd`) and can be run in batch mode (`cgx -b`). It is useful for meshing CAD geometry, but it was not needed here: the beam mesh is generated in Python.
3. **Existing Python helpers** (pycalculix, ccx2paraview, meshio). They were considered but not used:
   - pycalculix has not been actively maintained for years.
   - ccx2paraview converts results for visualisation, not for extracting numbers.
   - meshio targets mesh formats.
   - The app needs only a few specific blocks, so a dedicated `.frd`/`.dat` parser (~150 lines, `app/results_parser.py`) is simpler, has no dependencies, and is easy to explain in review.
4. **Library linking.** CalculiX is Fortran/C code without a stable API, so in-process calls are not practical. The process boundary is the official interface.
5. **Environment control.** `OMP_NUM_THREADS` and `CCX_NPROC_EQUATION_SOLVER` set the thread count. The Windows package includes:
   - `ccx_i4_static.exe`: SPOOLES/PaStiX solvers, no extra DLLs;
   - `ccx_i4.exe` and `ccx_i8.exe`: add PARDISO, but need Intel MKL (`mkl_rt.3.dll`).

   The static build was chosen so that installation needs no extra DLLs.

## 3. Findings about the solver's behaviour that shaped the design

- **ccx returns exit code 0 even on a singular model.** With the supports removed, it "solves" the system and reports displacements of about 1e11 mm, with no error text. The app therefore validates the results itself:
  - it checks for non-finite values;
  - it flags any displacement larger than L/2 as non-physical;
  - it checks equilibrium: the reactions must balance the applied load within 1 %.
- **`*ERROR` lines in the console log** are the reliable way to detect input errors. The exit code alone is not enough.
- **Reaction output (`RF`) excludes external load applied directly on constrained nodes.** For the pressure load, 1/6 of the first element's face load sits on the clamped nodes. The equilibrium check adds that share back. Without it the check was off by exactly 0.42 % at nx = 40.
- **`.frd` uses fixed 12-character float fields, and negative numbers touch each other** (e.g. `-1.2E+01-3.8E+00`). Splitting on whitespace is therefore wrong; the parser slices by column width instead.
- **The `*FREQUENCY` step's `.dat` output includes participation factors.** The app uses them to classify each mode automatically (vertical bending, lateral bending, torsion, axial), so each one can be paired with the right analytical formula.

## 4. Verification approach

Each run is checked against independent closed-form solutions:
- Euler-Bernoulli and Timoshenko beam theory for deflection;
- σ = M·c/I for bending stress;
- static equilibrium for the support reactions;
- the cantilever eigenvalue solution, f = (βL)²/(2πL²)·√(EI/ρA), for natural frequencies.

See [verification.md](verification.md) for the generated report and [test-results.txt](test-results.txt) for the automated test run.
