# Verification report

Generated 2026-11-25 00:56 by `demo/run_demo_cases.py` with CalculiX 2.24.
Every number in the CalculiX column comes from a real solver run (parsed from `.frd`/`.dat`).

## A. Steel S355, 1 kN tip load (baseline)

Mesh 40×4×2 C3D20R (320 elements, 2117 nodes), solve time 0.62 s.

| Quantity | Reference | CalculiX | Analytical | Diff | Status |
|---|---|---:|---:|---:|---|
| Tip deflection (mm) | Timoshenko beam (bending + shear) | 0.38186 | 0.38387 | -0.52% | pass (±2.0%) |
| Tip deflection (mm) | Euler-Bernoulli δ = P·L³ / (3·E·I) | 0.38186 | 0.38095 | +0.24% | info |
| Bending stress at mid-span (MPa) | σ = M·c / I | 5.9998 | 6 | -0.00% | pass (±2.0%) |
| Root bending stress (MPa) | σ = M·c / I | 12 | 12 | +0.00% | pass (±2.0%) |
| Support reaction (N) | Static equilibrium ΣF = 0 | 1000 | 1000 | +0.00% | pass (±0.1%) |
| Mode 1 frequency (Hz), lateral bending | f = (βL)²/(2πL²)·√(EI/ρA) | 41.912 | 41.776 | +0.33% | pass (±2.0%) |
| Mode 2 frequency (Hz), vertical bending | f = (βL)²/(2πL²)·√(EI/ρA) | 83.194 | 83.552 | -0.43% | pass (±2.0%) |
| Mode 3 frequency (Hz), lateral bending | f = (βL)²/(2πL²)·√(EI/ρA) | 259.68 | 261.8 | -0.81% | info |
| Mode 4 frequency (Hz), vertical bending | f = (βL)²/(2πL²)·√(EI/ρA) | 499.03 | 523.61 | -4.69% | info |

## B. Aluminium 6061-T6, same geometry and load

Mesh 40×4×2 C3D20R (320 elements, 2117 nodes), solve time 0.62 s.

| Quantity | Reference | CalculiX | Analytical | Diff | Status |
|---|---|---:|---:|---:|---|
| Tip deflection (mm) | Timoshenko beam (bending + shear) | 1.1626 | 1.1702 | -0.64% | pass (±2.0%) |
| Tip deflection (mm) | Euler-Bernoulli δ = P·L³ / (3·E·I) | 1.1626 | 1.1611 | +0.13% | info |
| Bending stress at mid-span (MPa) | σ = M·c / I | 5.9998 | 6 | -0.00% | pass (±2.0%) |
| Root bending stress (MPa) | σ = M·c / I | 12.001 | 12 | +0.01% | pass (±2.0%) |
| Support reaction (N) | Static equilibrium ΣF = 0 | 1000 | 1000 | +0.00% | pass (±0.1%) |
| Mode 1 frequency (Hz), lateral bending | f = (βL)²/(2πL²)·√(EI/ρA) | 40.982 | 40.802 | +0.44% | pass (±2.0%) |
| Mode 2 frequency (Hz), vertical bending | f = (βL)²/(2πL²)·√(EI/ρA) | 81.309 | 81.603 | -0.36% | pass (±2.0%) |
| Mode 3 frequency (Hz), lateral bending | f = (βL)²/(2πL²)·√(EI/ρA) | 253.87 | 255.7 | -0.72% | info |
| Mode 4 frequency (Hz), vertical bending | f = (βL)²/(2πL²)·√(EI/ρA) | 487.38 | 511.4 | -4.70% | info |

## C. Steel S355, 5 N/mm uniform load

Mesh 40×4×2 C3D20R (320 elements, 2117 nodes), solve time 0.64 s.

| Quantity | Reference | CalculiX | Analytical | Diff | Status |
|---|---|---:|---:|---:|---|
| Tip deflection (mm) | Timoshenko beam (bending + shear) | 0.71728 | 0.72157 | -0.59% | pass (±2.0%) |
| Tip deflection (mm) | Euler-Bernoulli δ = w·L⁴ / (8·E·I) | 0.71728 | 0.71429 | +0.42% | info |
| Bending stress at mid-span (MPa) | σ = M·c / I | 7.4817 | 7.5 | -0.24% | pass (±2.0%) |
| Root bending stress (MPa) | σ = M·c / I | 29.977 | 30 | -0.08% | pass (±2.0%) |
| Support reaction (N) | Static equilibrium ΣF = 0 | 5000 | 5000 | +0.00% | pass (±0.1%) |
| Mode 1 frequency (Hz), lateral bending | f = (βL)²/(2πL²)·√(EI/ρA) | 41.912 | 41.776 | +0.33% | pass (±2.0%) |
| Mode 2 frequency (Hz), vertical bending | f = (βL)²/(2πL²)·√(EI/ρA) | 83.194 | 83.552 | -0.43% | pass (±2.0%) |
| Mode 3 frequency (Hz), lateral bending | f = (βL)²/(2πL²)·√(EI/ρA) | 259.68 | 261.8 | -0.81% | info |
| Mode 4 frequency (Hz), vertical bending | f = (βL)²/(2πL²)·√(EI/ρA) | 499.03 | 523.61 | -4.69% | info |

## D. Short deep beam L/h = 3 (theory limit)

Mesh 12×4×2 C3D20R (96 elements, 661 nodes), solve time 0.39 s.

> ⚠ L/h = 3.0 < 5: short, deep beam. Euler-Bernoulli theory ignores shear deformation, so expect the FE result to deviate noticeably (Timoshenko value is closer).

| Quantity | Reference | CalculiX | Analytical | Diff | Status |
|---|---|---:|---:|---:|---|
| Tip deflection (mm) | Timoshenko beam (bending + shear) | 0.010984 | 0.01116 | -1.58% | pass (±2.0%) |
| Tip deflection (mm) | Euler-Bernoulli δ = P·L³ / (3·E·I) | 0.010984 | 0.010286 | +6.79% | info |
| Bending stress at mid-span (MPa) | σ = M·c / I | 1.8 | 1.8 | -0.00% | pass (±2.0%) |
| Root bending stress (MPa) | σ = M·c / I | 3.6 | 3.6 | +0.00% | pass (±2.0%) |
| Support reaction (N) | Static equilibrium ΣF = 0 | 1000 | 1000 | +0.00% | pass (±0.1%) |
| Mode 1 frequency (Hz), lateral bending | f = (βL)²/(2πL²)·√(EI/ρA) | 461.88 | 464.18 | -0.50% | pass (±2.0%) |
| Mode 2 frequency (Hz), vertical bending | f = (βL)²/(2πL²)·√(EI/ρA) | 867.27 | 928.35 | -6.58% | deviates (±2.0%) |
| Mode 4 frequency (Hz), lateral bending | f = (βL)²/(2πL²)·√(EI/ρA) | 2589 | 2908.9 | -11.00% | info |

## Comparison of conditions A and B

| Result | A: steel | B: aluminium | B / A | Expected ratio |
|---|---:|---:|---:|---|
| Tip deflection (mm) | 0.3819 | 1.163 | 3.045 | E_steel/E_alu = 3.048 |
| Max bending stress (MPa) | 12 | 12 | 1.000 | 1.000 (statically determinate) |
| Lowest frequency (Hz) | 41.91 | 40.98 | 0.978 | √((E/ρ)_alu/(E/ρ)_steel) = 0.977 |
| Safety factor | 29.58 | 23 | 0.777 | yield ratio 276/355 = 0.777 |

## Failure handling

| Case | Outcome | Message shown to the user |
|---|---|---|
| E. No supports (rigid-body motion) | failed (invalid_results) | Non-physical result: displacement of 1.93e+11 mm exceeds half the span. The model is not adequately supported (rigid-body motion) or the load is far beyond the range of a linear analysis. |
| F. Load far beyond linear range (20 MN) | failed (invalid_results) | Non-physical result: displacement of 7.63e+03 mm exceeds half the span. The model is not adequately supported (rigid-body motion) or the load is far beyond the range of a linear analysis. |
