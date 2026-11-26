# Demo script (about 4 minutes)

Preparation: run `scripts\run.ps1` (or start uvicorn), open http://localhost:8004, and delete old runs in the Compare tab.

1. **Connection** (15 s). Point to the "CalculiX 2.24 connected" status with the green dot in the top bar. The backend found `ccx` and queried its version.
2. **Condition A: steel** (45 s).
   - Defaults: 1000 × 50 × 100 mm, steel S355, 1 kN tip load, medium mesh. Name it "Steel 1 kN".
   - Press **Run analysis** and point out the stepper stages: mesh → input deck → CalculiX solve → results.
   - Read the key figures: tip deflection ≈ 0.382 mm, root stress 12 MPa, safety factor ≈ 30, f₁ ≈ 41.9 Hz (lateral).
   - Rotate the 3D model and switch the colour to σxx to show tension at the top and compression at the bottom.
   - In the Natural frequencies list, click mode 2 to animate the vertical bending mode. Each frequency shows its theory value next to it.
3. **Verification** (40 s).
   - Open the Verification tab: every check passes within 2 %.
   - Explain Timoshenko vs Euler-Bernoulli, the singular clamp stress, and the equilibrium check.
4. **Condition B: aluminium** (40 s).
   - Pick the Aluminium 6061-T6 preset, rename the run to "Aluminium 1 kN", and run it.
   - Deflection rises about 3×. Stress is unchanged. f₁ barely changes, because E/ρ is similar.
5. **Compare** (40 s).
   - Open the Compare tab and tick both runs.
   - Changed inputs are highlighted, the % change is shown, and the deflection curves are overlaid.
   - Expected ratios: deflection ×3.05 = E_steel/E_alu; stress ×1.00.
6. **Change and repeat** (20 s). Click **Edit inputs** on the steel run, switch to a uniform load of 5 N/mm, and run again. All checks still pass.
7. **Invalid input** (15 s). Enter Length = −5 and Poisson's ratio = 0.6, then press Run. Field-level messages appear and nothing is sent to the solver.
8. **Failed execution** (25 s).
   - Under Advanced, set Support to "None" and run.
   - CalculiX exits "successfully" but returns about 1e11 mm displacements. The app catches this and shows a plain-language error with the raw solver log.
9. **Transparency** (15 s). Open the Solver files tab and open `beam.inp` / `beam.dat`: these are the real files the solver read and wrote.

To regenerate the numbers without the UI, run `.venv\Scripts\python -m demo.run_demo_cases`. It writes `docs/verification.md`.
