# Demo script (about 4–5 minutes)

Preparation:
- Run `scripts\run.ps1` (or start uvicorn) and open http://localhost:8004.
- Delete old runs in the **Compare** tab: hold the bin icon until the ring fills.
- Optional: put `ANTHROPIC_API_KEY` in `.env` and restart. This turns on the "Explain in plain words" card (step 3).

1. **Connection** (15 s). Point to "CalculiX 2.24" with the green dot in the top bar. The backend found `ccx` and queried its version.
2. **Condition A: steel** (45 s).
   - In the empty state, click the **Steel beam** example: 1000 × 50 × 100 mm, S355 steel, 1 kN tip load, Balanced accuracy.
   - Press **Run analysis** (or Ctrl+Enter). Point out the stepper: mesh → input deck → CalculiX solve → results.
   - Read the verdict card: the safety gauge, "Stress uses … % of the material's strength", and the tip drop.
   - Read the key numbers: tip deflection ≈ 0.382 mm, max bending stress 12 MPa, safety factor ≈ 30, lowest vibration ≈ 41.9 Hz (lateral). Each number shows its "theory" difference chip.
3. **AI explanation** (20 s, only with an API key). Click **Ask Claude**. Claude explains the run in plain words: what happens, whether it is safe, why the checks can be trusted, and what to try next. It uses only this run's numbers, and the card says so. Without a key, the card shows how to turn the feature on.
4. **3D view** (30 s).
   - Rotate and zoom the 3D model. Switch the colour to σxx: tension at the top, compression at the bottom.
   - In **Show**, pick a vibration mode. The beam vibrates, while the axes and most labels stay still. Rotating or zooming still works during the animation.
5. **Verification** (40 s).
   - Click "… checks agree with beam theory", or open the **Verification** tab. Every graded check passes within 2 %.
   - Explain Timoshenko vs Euler-Bernoulli, the singular clamp stress, and the equilibrium check.
6. **Condition B: aluminium** (40 s).
   - Click **Change inputs**, then set Material to Aluminium 6061-T6. Under **More options**, rename the run "Aluminium, tip load". Then run.
   - Deflection rises about 3×. Stress is unchanged. f₁ barely changes, because E/ρ is similar.
7. **Compare** (40 s).
   - Click **Compare with previous**, or open the **Compare** tab and tick both runs.
   - Changed inputs are highlighted, the % change from the baseline is shown, and the deflection curves are overlaid.
   - Expected ratios: deflection ×3.05 = E_steel/E_alu; stress ×1.00.
8. **Change and repeat** (20 s).
   - In the Compare history, click the pencil on the steel run. Its inputs return to the form.
   - Switch Load to **Spread load**, set 2 N/mm, and run again. All checks still pass.
9. **Invalid input** (15 s).
   - Click the pencil next to Length, type −5 and press Enter. Open **Material properties** and set Poisson's ratio to 0.6.
   - Press Run: field-level messages appear and nothing is sent to the solver.
10. **Failed execution** (25 s).
    - Under **More options**, set "Support at the left end" to "None: unsupported, will fail", then run.
    - CalculiX exits "successfully" but returns about 1e11 mm displacements. The app catches this and shows a plain-language error with the raw solver log.
11. **Transparency** (15 s). Open the **Files** menu on the results page, or the **Files** tab. Open `beam.inp` / `beam.dat`: these are the real files the solver read and wrote.

To regenerate the numbers without the UI, run `.venv\Scripts\python -m demo.run_demo_cases`. It writes `docs/verification.md`.
