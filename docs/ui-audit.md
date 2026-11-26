# UI audit and v2 redesign (React + Tailwind + shadcn structure)

Date: 2026-11-26. Scope: the whole web UI (setup panel, Results, Verification, Compare, Solver files, errors, loading states).

## Why the v1 UI had too much text and was hard to understand

v1 (still available at `/legacy`) was accurate but written for an FE engineer:

1. **No answer first.** Results opened with four numbers, and each had a subline like `theory 0.384 · −0.5 % · L/2620`. The user had to work out for themselves whether the beam was safe.
2. **Jargon in the layout.** σxx, von Mises, C3D20R, Euler-Bernoulli, "neutral axis", "Exaggeration", "Colour by". There were no explanations, or long inline ones.
3. **Long paragraphs that were always visible.** The empty state, the lead text on each tab, 6 assumptions always expanded, a description under every file.
4. **No guided start.** The first screen was one paragraph. There were no examples, so a new user had to invent 12 numbers before seeing anything.
5. **Form as a spreadsheet.** 8 numeric boxes all visible at once (geometry, 4 material properties, load) and no feel for sensible ranges.
6. **Comparing took several steps.** Go to the Compare tab, find runs in a table, tick two.
7. **Hard to integrate.** One 640-line `app.js` that built HTML strings with `innerHTML`. There were no components or types, and no way to drop in shadcn or React components.

## Ratings (self-assessed, 1–10)

| Criterion | v1 | v2 | What changed |
|---|---|---|---|
| Amount of text / clarity | 4 | 8 | One-sentence verdict first; jargon moved into `?` tooltips; assumptions folded; shorter labels ("Spread load", "Lowest vibration") |
| Understanding of the app | 4 | 8 | Start screen: "Will this beam hold?", 3-step strip, 3 one-click examples; numbered setup sections 1–4 |
| Usability | 6 | 8 | Drag sliders with snap dots plus a pencil for exact values; material properties hidden unless needed; "Compare with previous" in one click; Ctrl+Enter; deep links `#verify`, `#compare` |
| User friendliness | 5 | 8 | Plain language ("Safe", "Stress uses 4 % of the material's strength"); every failure says what to try next |
| Integrability | 5 | 9 | Vite + React 18 + TypeScript + Tailwind v4, shadcn layout (`components.json`, `@/components/ui`, `@/lib/utils`); typed API client; FastAPI unchanged |
| Satisfaction / feel | 4 | 8 | Purposeful motion (below), dark/light toggle, gauge and count-up figures |

Remaining gaps, honestly:
- No screen-reader audit yet (ARIA roles are in place, but not tested with NVDA).
- Sliders snap to 10 stops on release, so off-grid values need the pencil.
- Delete has no undo; hold-to-confirm reduces mistakes.
- No guided tour.

## Components and their motion (each one is different on purpose)

| Component | File | Effect | Source |
|---|---|---|---|
| AnimatedDropdown | `components/ui/animated-dropdown.tsx` | Chevron rotates; list scales in; rows slide in one after another | 21st.dev / emerald-ui (MIT), copied as is. Used as the **Files** download menu |
| InlineSlider | `components/ui/range-slider-inline.tsx` | Inset fill; the thumb splits around its labels; bouncy grab; spring glide to snap stops | 21st.dev, copied as is. The missing `range-slider-inline-utils/*` (useSlider, snap, touch, ease) were written for this project |
| AnimatedSelect | `animated-select.tsx` | Same motion as the dropdown, plus a hover pill that glides between rows, a check mark that draws itself, and a blur-in. Full keyboard support | Own, derived from AnimatedDropdown |
| SliderField | `slider-field.tsx` | InlineSlider ⇄ text box with a 3D flip; shakes on error; error message unfolds | Own |
| SegmentedControl | `segmented-control.tsx` | Spring "puck" slides between options | Own |
| AnimatedTabs | `animated-tabs.tsx` | Hover ghost follows the pointer; spring underline | Own |
| ShimmerButton | `shimmer-button.tsx` | Shine sweeps across on hover; ripple from the click point; moving stripes and a spinner while busy; label slides | Own |
| RunStepper | `run-stepper.tsx` | Rail fills with a spring; active node pulses; finished nodes pop and draw a check mark | Own |
| SafetyGauge | `safety-gauge.tsx` | Arc draws itself; needle overshoots and settles | Own |
| AnimatedNumber | `animated-number.tsx` | Figures count to the new result after each run | Own |
| SpotlightCard | `spotlight-card.tsx` | Cursor spotlight plus a slight 3D tilt (example cards) | Own |
| HoldToConfirm | `hold-to-confirm.tsx` | Press and hold to delete; the fill sweeps; releasing early springs it back | Own |
| Toast | `toast.tsx` | Springs up with a countdown bar | Own |
| InfoTip | `info-tip.tsx` | Blur and lift for jargon explanations | Own |
| Collapsible | `collapsible.tsx` | Height unfold; chevron turns a quarter | Own |
| ThemeToggle | `theme-toggle.tsx` | Sun and moon spin and swap | Own |
| BeamSchematic | `features/beam-schematic.tsx` | Beam proportions morph; free end sags with the load; load arrows drop in | Own |

All motion respects `prefers-reduced-motion`. The CSS override is global, and the gauge, number and slider components check `useReducedMotion`.

## Verification of the redesign

- `npm run build` (type check plus bundle) is clean. Backend `pytest`: 25 passed.
- Driven through Chrome DevTools Protocol (not unit tests):
  - Typing −5 in Width shows "Must be greater than 0" under the field. The field stays in text mode, so the bad value stays visible, and a top banner appears.
  - A valid run shows the stepper (Mesh → Input file → Solve → Check), then the results and a toast.
  - Support "None" makes CalculiX finish with non-physical displacements. The app shows "The solver ran, but the results are not physical", a "Try:" hint, the folded solver output, and a note that results below are from an earlier run.
  - At a 400 px viewport, `scrollWidth` is 400 (no horizontal scroll).
- Screenshots: `docs/screenshots/v2-*.png`.

## Bug sweep after live review (Nov 26)

Reported by the user during live testing, then found by an automated sweep (`frontend/tests/ui-sweep.mjs`, 32 checks, all pass):

| Bug | Cause | Fix |
|---|---|---|
| "Support at the left end" list invisible | List was clipped by the sidebar's scroll box | Selects render the list in a portal with fixed position and open upward when there is no room below |
| Scrollbar next to the tab bar | Spring underline at `-bottom-px` overflowed a scroll container by 1 px | Underline moved inside; scrollbar hidden |
| Could not rotate, pan or zoom the 3D model during a mode animation | `Plotly.restyle` every 60 ms cancelled the drag gestures | Animation pauses while the pointer is down or the wheel is used. The camera is saved with `relayout`, so `uirevision` keeps it afterwards and when switching back to the static view |
| Tooltips clipped in the sidebar and tables | Same clipping as the selects | Tooltips use a portal and are clamped to the viewport |
| Chart colours one theme behind after toggling | Child effects (Plotly) ran before the hook set `data-theme` | Theme is applied synchronously in the toggle |
| Deflection-chart zoom reset when other controls changed | `Plotly.react` without `uirevision` | `uirevision: "keep"` |
| Tabs cut off on phones (the Files tab was hidden) | Tab bar was 506 px wide in a 400 px viewport | Compact tabs on small screens (no icons, less padding) |
| Blank tab after deleting the open run | Verification and Files need a current run | Falls back to Results |
| Files menu could run past the right edge | Long names in a centred list | Short file names |

The sweep checks, at 1440 px and 400 px on every tab: no horizontal page scroll, no unintended scrollbars, every select and menu fully visible and closing on Escape, every tooltip inside the viewport, 3D rotate and zoom during animation with the camera kept, 2D zoom kept, chart colours following the theme, and no console errors.
| Axes, grid and tick numbers jumped every frame of a mode animation | Plotly autorange refit to each frame | An invisible, never-restyled trace marks the corners of the whole swing, so autorange is constant. Only the beam and a "tip" marker move |
| Wheel zoom did nothing during a mode animation | Plotly ignores wheel zoom while 3D traces are restyled | During animation the app handles the wheel itself (scales the camera eye, commits it with `relayout`) |
| Segmented puck and tab underline flew in from the top when a run started | framer `layoutId` measures in viewport coordinates, so the page shift from the progress panel moved them | Indicators measured inside their own control (`hooks/use-indicator.ts`) |
| Run button looked noisy | Diagonal stripes and a coloured glow | Flat button, subtle shadow, thin progress sweep along the bottom while solving |
