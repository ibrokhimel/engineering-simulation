# Task 4 — Engineering Simulation Software Integration

> Status: **Working implementation.** A web app drives the CalculiX finite element solver to analyse a 3D cantilever beam (static load and natural frequencies) and verifies every result against beam theory.

![Results](docs/screenshots/v2-results-light.png)

> **UI v2 (Nov 26):** the interface is now React + TypeScript + Tailwind with a shadcn component layout and purposeful motion. It leads with a plain-language verdict and has one-click examples. The audit, the ratings and the component list are in [docs/ui-audit.md](docs/ui-audit.md). The original vanilla UI is still served at `/legacy`.

## What it does

1. **Define the problem.** The user enters:
   - beam length, width and height;
   - the material, from a preset or custom values (E, ν, ρ, yield);
   - the load case: a point load at the tip or a uniform load along the span, plus its magnitude;
   - the mesh density.
2. **Prepare the analysis.** The app generates a structured 3D mesh of 20-node quadratic bricks (C3D20R) and writes a CalculiX input deck (`beam.inp`) with:
   - the material and the clamped support;
   - a static step with the load;
   - a frequency step for the first 4 modes.
3. **Execute.** The real `ccx` solver runs as a subprocess. The UI shows live stages (mesh → input deck → solve → results), and the user can cancel the run.
4. **Retrieve.** The app parses `beam.frd` (nodal displacements and stresses, mode shapes) and `beam.dat` (tip displacements, reactions, eigenvalues, participation factors).
5. **Present.** The Results tab shows:
   - key figures: tip deflection, maximum bending stress, safety factor against yield, lowest natural frequency;
   - an interactive 3D deformed model coloured by stress, with animated mode shapes;
   - the deflection curve compared with the analytical curve;
   - optional **AI explanation**: Claude turns the finished run (inputs, results, checks, warnings) into a short plain-language explanation. It can only describe the solver's numbers, never produce them.
6. **Verify.** The Verification tab compares each FE quantity with a closed-form solution and shows pass/deviates status with tolerances.
7. **Repeat and compare.** "Change inputs" goes back to the form, and the pencil on a run in the Compare history copies that run's inputs into it. The Compare tab puts up to 4 runs side by side, with the % change from a baseline and overlaid deflection curves.
8. **Handle errors.** The app catches:
   - invalid inputs, with messages attached to the field;
   - a missing solver;
   - solver errors (`*ERROR` in the log);
   - timeouts;
   - cancellation;
   - **solver runs that "succeed" but return non-physical results**, detected by sanity and equilibrium checks.

## Demo

- Start the app (see below) and open <http://localhost:8004>.
- Demo script: [demo/DEMO.md](demo/DEMO.md). It covers 2 input conditions (steel vs aluminium), the comparison, verification and a failure case.
- To reproduce the verification numbers headlessly, run `.venv\Scripts\python -m demo.run_demo_cases`. It writes [docs/verification.md](docs/verification.md).
- Video: [demo/demo.mp4](demo/demo.mp4) (1 min 33 s, captions, no audio). It is a real run in Chrome, driven by [demo/record_video.py](demo/record_video.py) (Playwright) against the live backend and CalculiX. It shows condition A (steel), the verification tab, condition B (aluminium), the comparison, an invalid input that never reaches the solver, an unsupported beam that the app flags as a failed run, and the solver files. To re-record: start the server with an empty `runs/` folder, then run `python demo/record_video.py <output-dir>` with Playwright installed (`pip install playwright`, `playwright install ffmpeg`; it uses the installed Chrome).

## Setup and execution

Requirements: Windows 10/11, Python 3.11+ (tested with 3.13), and internet access once to download CalculiX.

```powershell
cd 04-engineering-simulation
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
powershell -ExecutionPolicy Bypass -File scripts\setup_solver.ps1   # downloads CalculiX 2.24 -> solver\bin\ccx.exe
.\.venv\Scripts\python -m uvicorn app.main:app --port 8004
# open http://localhost:8004
```

Optional AI explanations: copy `.env.example` to `.env`, set `ANTHROPIC_API_KEY`, and restart the server. Without a key the app works the same, and the Results tab shows how to turn the feature on. `.env` is git-ignored.

The built UI (`web/dist`) is committed, so **Node.js is not needed to run the app**. To change the UI:

```powershell
cd frontend
npm install
npm run dev     # http://localhost:5173, proxies /api to the backend on :8004
npm run build   # type-checks and writes ../web/dist, which FastAPI serves at /
```

`scripts\run.ps1` does the Python steps in one go. To use a CalculiX that is already installed, set `CCX_PATH` to its `ccx` executable. On Linux and macOS, install `ccx` from your package manager; the app also finds `ccx` on `PATH`.

Tests: `.\.venv\Scripts\python -m pytest`. The 25 tests include real solver runs.

## Research summary

Full notes: [docs/research.md](docs/research.md).

Candidates compared:
- CalculiX
- Code_Aster
- Elmer
- OpenFOAM
- OpenSees/PyNite
- commercial Ansys/Abaqus

**CalculiX** was chosen because:
- it is real, widely used open-source FEA with official Windows binaries;
- it uses the industry-standard Abaqus keyword input format;
- it has a clean, inspectable automation interface: text input deck → CLI solver → text results.

Interfaces investigated:
- batch execution through the CLI (used);
- CalculiX GraphiX batch scripting;
- Python wrappers;
- in-process linking (not practical).

Key findings:
- ccx exits with code 0 even for an unsupported (singular) model, so the results must be validated independently.
- Reaction forces exclude load applied directly on constrained nodes.
- `.frd` floats are fixed-width and can touch each other, so they cannot be split on whitespace.

## Technical decisions

| Decision | Reason |
|---|---|
| **3D solid model (C3D20R) instead of 1D beam elements** | The solver really computes something beam theory does not assume: 3D stress, shear deformation, the clamp effect and torsion modes. Beam theory then serves as an *independent* check rather than a tautology. |
| **Own structured mesher** (`app/mesh.py`) | A box needs no CAD or Gmsh. Node numbering follows the C3D20 convention and is unit-tested (orientation, node count, surface area). |
| **Consistent nodal loads for the tip load** | For a quadratic face, the consistent split is −1/12 at the corners and +1/3 at the mid-sides. Equal nodal forces would produce spurious local stresses. |
| **Uniform load as `*DLOAD` pressure** | Uses the solver's own load integration and exercises a second CalculiX loading mechanism. |
| **Static and modal steps in one deck** | One solver call produces deflection, stress and frequencies. |
| **Root stress read ≥ 1 h from the clamp** | At the clamp corner the FE stress is a mathematical singularity that grows with mesh refinement. The app reads the stress where Saint-Venant's principle applies and projects it to x = 0 with the moment shape. The raw peak is still shown, labelled as such. |
| **Mode classification by participation factors** | Pairs each FE mode with the correct analytical formula (vertical vs lateral bending) automatically. |
| **FastAPI backend, background thread per run, one solver at a time** | Keeps the UI responsive, allows polling of progress stages and cancellation (`Popen.kill`), and avoids oversubscribing CPU cores. |
| **Run folders on disk** (`runs/<id>/`) | History survives restarts. Every number in the UI can be traced to `beam.inp`/`.dat`/`.frd`, which can be downloaded from the Files tab or the Files menu. |
| **React + TypeScript + Tailwind v4, shadcn layout** (`frontend/`, v2) | Typed components replace one 640-line `innerHTML` script. The shadcn structure (`components.json`, `@/components/ui`, `@/lib/utils` `cn`) lets 21st.dev/shadcn components drop in unchanged. The build is committed to `web/dist`, so running still needs only Python. |
| **Plotly stays vendored as a global** | Works offline, avoids a 3 MB npm bundle, and `mesh3d` handles the 3D view. React wraps it in `features/plots.tsx`. |
| **AI explains, the solver decides** (`app/explain.py`) | Claude gets only the finished run's inputs, summary, checks and warnings (no mesh arrays) and returns a fixed structure (headline, what happens, is it safe, can we trust it, try next) via structured outputs. The prompt forbids inventing or recomputing numbers. The result is cached as `runs/<id>/explain.json`, so reopening a run costs nothing. Low effort keeps it fast and cheap. A missing key or a failed call never touches the analysis. |
| **Units: mm–N–MPa–tonne–s** | A consistent system for ccx; frequencies come out directly in Hz. Users enter familiar units (GPa, kg/m³), which are converted in one place. |

## UI/UX decisions

**v2 (React redesign).** Full audit, ratings and per-component motion: [docs/ui-audit.md](docs/ui-audit.md).
- **Answer first.** A safety gauge plus one sentence ("Safe. Stress uses 4 % of the material's strength. The free end drops 1.16 mm.") comes before any table.
- **Less text.** Jargon lives behind `?` tooltips. Assumptions and material properties are folded. Labels are plain ("Spread load", "Lowest vibration", "Accuracy: Fast / Balanced / Precise").
- **Guided start.** "Will this beam hold?", a 3-step strip and 3 one-click examples (steel, the same beam in aluminium, a timber shelf).
- **Inputs you can feel.** Inline sliders snap to sensible values. A pencil gives exact entry, and invalid values stay visible with the error under the field.
- **One-click comparison.** "Compare with previous" in the results header. Changed inputs are highlighted, and results show ↑/↓ % against the baseline.
- **AI on request, clearly labelled.** "Explain in plain words" sits under the key numbers. It runs only when the user clicks **Ask Claude**, shows a shimmering skeleton while it writes, staggers the sections in, and says which model wrote it and that the solver numbers are the source of truth. **Rewrite** asks again. Errors are specific ("the API key was rejected. The analysis itself is fine.").
- **Motion with a job.** Each component has its own effect (a sliding puck, a spring underline, an arc that draws itself, count-up figures, hold-to-delete). Everything respects reduced-motion.

**v1 notes** (still true where not replaced above):

- **Inputs on the left, results on the right.** The form stays visible, which makes "change a value → run again" the natural loop. Ctrl+Enter runs the analysis.
- **Live schematic** of the beam, support and load updates as values change, so mistakes such as a wrong load case are visible before running.
- **Engineering units on every field.** Material presets fill in typical values, and editing any value switches the preset to "Custom" so the label never lies.
- **The mesh hint** shows the element count before running, so the user knows what "Fine" costs.
- **Explicit processing states.** A 4-stage stepper (mesh → input deck → solve → results), a disabled Run button with a spinner, and a Cancel button that stops the solver process.
- **Errors in plain language.** Field-level validation messages; failures explain the cause ("model not supported → rigid body motion"); the raw solver log is available in a collapsible section for experts.
- **Headline figures first** (4 key figures), then the 3D view, then the detailed checks. The safety factor uses status colour plus icon plus text, never colour alone.
- **Trust by transparency.** A Verification tab with tolerances and notes, a list of assumptions, and downloadable raw solver files.
- **Comparison.** The baseline is the first selected run. Changed inputs are highlighted, results show % change, and each run keeps a fixed series colour in the table, legend and chart.
- **Visual design.** A validated colour-blind-safe palette; a sequential single-hue scale for stress magnitude and a diverging scale for signed σxx; light and dark themes; keyboard focus rings; a responsive layout down to phone width.
- **Design pass with the unslop method.** The interface was redesigned following the [unslop](https://github.com/heydamir/unslop) method (by Damir Sokolovsky, CC BY 4.0): an audit for generic, AI-generated-looking UI patterns, then fixes to spacing, colour, icons, copy, type, layout, details, visuals and motion, in that order. The direction chosen for this product:
  - **Character:** exact, sober, like a lab instrument. **World:** a drawing office and test lab.
  - **Quiet chrome:** graphite neutrals, faint borders, a 4 px spacing grid and matching corner sizes. One drafting-blue accent, used only for the Run button, the active tab and step, and the key figure.
  - **One focal point:** the 3D stressed beam is the largest element. The deflection chart sits next to a list of natural frequencies, and clicking a mode animates it in 3D.
  - **Signature:** every CalculiX figure carries its theory value next to it in monospace (`theory 0.384 · −0.5 %`), on the key figures, the frequency list and the checks.
  - **Type:** IBM Plex Sans for the interface and Plex Mono for numbers and units, stored with the app so it works offline. Sentence-case labels, weights 400–500, tabular figures.
  - **Line icons** (lucide) replace the text symbols. The schematic is drawn like a drawing sheet with dimension lines. Deleting a run takes two clicks on the same button instead of a browser pop-up (v2: press and hold until the ring fills). Motion is limited to short colour and surface changes and one fade-in when results open.

## Testing and verification

- **Analytical verification.** [docs/verification.md](docs/verification.md) is generated from real runs. Medium mesh, steel, 1 kN tip load:
  - tip deflection −0.52 % vs Timoshenko (+0.24 % vs Euler-Bernoulli);
  - mid-span stress −0.00 %;
  - root stress +0.00 %;
  - reaction 0.00 %;
  - first lateral and vertical bending frequencies +0.33 % and −0.43 %.

  The uniform load case agrees within 0.6 %.
- **Two input conditions, steel vs aluminium:**

  | Ratio (aluminium / steel) | FE result | Theory |
  |---|---|---|
  | Deflection | 3.045 | E ratio 3.048 |
  | Stress | 1.000 | 1.000 (statically determinate) |
  | Frequency | 0.978 | √(E/ρ) ratio 0.977 |
- **Expected deviations are explained, not hidden:**
  - For a short beam (L/h = 3), Euler-Bernoulli is off by +6.8 % while Timoshenko stays within 1.6 %. The app warns about this case.
  - Higher modes are overestimated by Euler-Bernoulli theory and are marked "for reference".
- **Automated tests.** `pytest` runs 29 tests ([docs/test-results.txt](docs/test-results.txt)):
  - hand-calculation checks of the analytical module;
  - input validation;
  - mesh orientation, node count and surface area;
  - consistent load totals;
  - the fixed-width parser;
  - end-to-end solver runs for 4 configurations, with all checks passing;
  - linearity (2× load → 2× deflection) and stiffness scaling (E/3 → 3× deflection);
  - the unsupported model reported as a failure;
  - cancellation;
  - API validation format and file-access restriction;
  - the AI explanation with a fake client: the request carries the run's facts but no mesh, the response sections, refusal handling, and "no key" reported as unavailable.
- **Manual UI checks.** Screenshots in [docs/screenshots](docs/screenshots). The `v2-*` files show the React UI: results light and dark, verification, compare, and a 400 px phone width.
- **UI flows driven in Chrome via DevTools Protocol** (v2): invalid input → field error; valid run → stepper → results → toast; unsupported beam → failure banner with hint and solver log; no horizontal scroll at 400 px. `frontend/tests/ui-sweep.mjs` repeats 32 layout and interaction checks (0 problems). The AI card was checked live for the loading, error (rejected key) and cached-explanation states. See [docs/ui-audit.md](docs/ui-audit.md).

## External software, libraries and services
| Name | Version | Role | Own work vs external |
|------|---------|------|----------------------|
| CalculiX ccx | 2.24 (Windows static build) | FEA solver that runs the actual simulation | External (GPL), downloaded by setup script, not modified |
| FastAPI | 0.165 | HTTP API | External library |
| Uvicorn | 0.54 | ASGI server | External library |
| Pydantic | 2.14 | Input schema and validation | External library |
| NumPy | 2.5 | Post-processing arrays | External library |
| Plotly.js | 2.35.2 | 3D model and charts in the browser | External library (vendored in `web/vendor`) |
| React / React DOM | 18.3 | UI framework (v2) | External library |
| Vite, TypeScript | 8 / 7 | Build and type checking (v2) | External tools |
| Tailwind CSS (+ @tailwindcss/vite) | 4.3 | Styling (v2) | External library |
| framer-motion / motion | 14 | Animations (v2) | External library |
| lucide-react | 1.x | Icons (v2) | External (ISC) |
| clsx, tailwind-merge | 2 / 3 | `cn()` class helper (shadcn convention) | External libraries |
| AnimatedDropdown (emerald-ui, via 21st.dev) | 1.0.0 | Files download menu; motion basis for AnimatedSelect | External component (MIT), copied as is into `frontend/src/components/ui/animated-dropdown.tsx` |
| InlineSlider (21st.dev) | — | Slider inputs | External component, copied as is into `range-slider-inline.tsx`; its missing `range-slider-inline-utils/*` helpers were written for this project |
| Anthropic Python SDK (`anthropic`) | 2.13 | Calls the Claude API for the optional AI explanation | External library |
| Claude API (`claude-opus-5-5`) | — | Writes the plain-language explanation of a finished run | External service, optional; needs the user's own API key in `.env` |
| pytest / httpx | 9.2 / 0.28 | Tests | External libraries |
| IBM Plex Sans / Plex Mono | 5.1 (Fontsource build) | Interface and figure typefaces | External (SIL OFL 1.1), vendored in `web/vendor/fonts` |
| lucide icons | — | Line icons (inline SVG paths) | External (ISC) |
| unslop | — | UI redesign method and audit checklist | External method (CC BY 4.0, Damir Sokolovsky); the resulting design and code are own work |
| Claude (AI assistant) | — | Assisted with code and docs during development | All design decisions, verification and review by the author |

Own work:
- mesher, input-deck writer, solver runner, `.frd`/`.dat` parsers;
- analytical verification module and post-processing;
- run management and API;
- the whole web UI (v1 vanilla, and v2 React apart from the two 21st.dev components above);
- tests and documentation.

## Limitations and incomplete functionality

- **One geometry family:** a prismatic rectangular cantilever with one fixed end. There are no holes, tapers, I-sections, or CAD import.
- **Linear analysis only:** linear elastic material and small deflections. The app warns when deflection exceeds 5 % of the span, but it does not run a nonlinear analysis.
- **Fixed load cases:** a vertical tip load and a uniform load. There are no combined, lateral or thermal loads.
- **Frequencies are for the unloaded beam:** no prestress and no damping.
- **Structured mesh only**, with no mesh-convergence study automated in the UI (it can be done manually with the Coarse/Medium/Fine runs and the Compare tab).
- **The AI explanation** needs an Anthropic API key and internet access. It was tested with a mocked client and with a rejected key; text quality depends on the model. It is a teaching aid, not a design check.
- **Single-user local server** that runs one solve at a time, with no authentication. Run history is stored as folders on disk.

## Next steps

1. **More geometry:** I-, T- and hollow sections, and a simply supported or fixed-fixed beam (~1 day each with an analytical reference).
2. **Gmsh integration** for arbitrary 2D/3D CAD shapes (e.g. a plate with a hole, verified against Kirsch's stress concentration of 3) (~2 days).
3. **Automatic mesh-convergence study** (Richardson extrapolation) as a one-click action (~0.5 day).
4. **Nonlinear geometry** (`*STATIC, NLGEOM`) and buckling (`*BUCKLE`) steps, compared with Euler's critical load (~1 day).
5. **AI assistant, part 2:** the explanation after a run is done. Next, describe a problem in plain language and Claude fills in the form, then a follow-up chat about one run (~1 day).
6. **Export** of a PDF report per run, and Docker packaging for Linux deployment.
