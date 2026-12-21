# DEM accretion-sandbox spike: can emergent physics reproduce the Akiyoshi limestone story?

Date: 2026-12-18. Files: `index.html` (prototype), `test.js` (harness), `results/` (raw sweep JSON, logs, perf), `snaps/` (state snapshots), `shots/` (PNG).

## Short answer

| Step | Emergent DEM result | Runs |
|---|---|---|
| (1) Limestone cap cut off from the basalt | **Yes, robust.** The limestone–basalt (LS–B) bonds break completely whenever their strength is ≤ 30 (sediment is 25, limestone 300). The cap is sheared backwards onto the seamount's trailing flank at the deformation front, before it reaches the backstop. | LS–B bonds fully broken in 33/36 main-sweep runs (all but LS–B 300). Cap separated (≥ 50 %) from the main basalt body in 29/36. The 7 misses are 3× LS–B 300, 3× rigid seamount (cap subducted), 1× sed 6. |
| (2) Cap carried upward | **Sometimes, modest.** The cap rises by underplating: chert and trench fill are stacked beneath it. No discrete out-of-sequence thrust (OOST) forms on its own. Default settings: final mean uplift +0.23 H (mean of 3 seeds, sign varies by seed). Thick trench fill (sed 18): +1.8 H. With the guided splay: +2.7 H, ending about 1–2 H below the wedge surface. | detach + stays in wedge + net uplift: 18/36 main, 5/15 guided |
| (3) Cap overturned | **No.** No run reached ≥ 50 % inverted top/bottom pairs. Best: 27 % of coherent pairs, maximum tilt about 90°, and only in a soft cap that fragments. | 0/51 |
| Basalt subducts while the limestone stays | **No.** A bonded (deformable) seamount is beheaded at its base and 76–86 % of the basalt is accreted together with the cap. A rigid (kinematic) seamount subducts, but drags the cap down with it under the lifted backstop. | 0/51 |

H = original cap thickness (8 units). "Uplift" is measured against the cap's initial level on the flat incoming plate, which is the same as its level on arrival at the trench.

**Recommendation: (b) guided physics.** Use DEM for the wedge, the cap shearing and underplating (these emerge). Add a triggered weak splay fault for uplift, and a scripted rigid-body roll for the overturn. Details are at the end.

## What was built

* **`index.html`**: one file, no libraries, Canvas2D.
  * The physics source sits in `<script id="physics-src" type="text/plain">`. It runs in a Web Worker built from a Blob URL (default), or on the main thread with `?sync=1`. Node loads the same text for sweeps.
  * The worker posts `Float32Array` positions and `Uint8Array` colour indices each batch, as transferables. The main thread only draws.
* **DEM model**:
  * About 3,900 free disks (radii 0.62–1.0 r0) plus 692 kinematic plate disks. Typed arrays throughout.
  * Verlet neighbour list with skin 0.4 r0, built on a cell grid and rebuilt when any particle has moved more than skin/2. Tangential-spring history is carried across rebuilds by a sorted merge.
  * Contacts: linear spring-dashpot normal force (kn 1500, damping ratio 0.35) plus a tangential spring with a Coulomb cap. Particle rotation is locked (this stands in for rolling resistance).
  * Breakable cohesive bonds between touching particles of compatible bodies: a tension spring plus a shear spring, each with a strength threshold. Faults emerge as bands of broken bonds.
  * Gravity, weak global damping, semi-implicit Euler time stepping with dt = 0.22·√(m_min/kn) = 0.0062 at r0 = 1 (about 1/10 of the single-contact critical step).
* **Geometry, in nondimensional units (r0 = 1)**:
  * The oceanic plate is a kinematic conveyor of disks: flat for x > 160 (the trench), then bending smoothly to a 10° dip.
  * The rigid backstop is a polygon with a 60° face. It is a *lid with one vertical degree of freedom* (weight 5000) resting on a stop that leaves a 5-unit subduction channel. A seamount can lift it (forearc uplift).
  * Particles that exit at x < 0 through the channel count as subducted.
* **Layers, from the plate up**:
  * Chert: 1 row, bonded.
  * Weak décollement: 1 row, unbonded, μ_dec.
  * Trench fill: banded beige marker layers; thickness = `sed`, about 20 % thicker near the trench.
  * Pre-built older wedge.
  * Seamount: a trapezoid 90 units wide and 18 high, bonded to the plate with unbreakable bonds. Its cap is 30 × 8 limestone in two shades (top sub-layer lighter).
* **Piston**: a wall that moves with the plate at the tail of the incoming sheet, standing in for an infinitely long plate (see problem 2).
* **Colours**: as in the pamphlet. Particles whose bonds broke within the last 10 units of plate travel are drawn dark, so *active* faults show as dark bands.
* **UI**:
  * Controls: play/pause, reset, Akiyoshi preset, plate speed, sediment supply, décollement μ, LS–B bond (log slider, live), seamount on/off, guided splay on/off, seed.
  * HUD: particles, steps/s, frame ms, fps, substeps per frame, and the limestone metrics.
* **Hooks on `window.__sim`**:
  * `reset(params, seed)`, `step(n)` (synchronous with `?sync=1`; returns Promises in worker mode), `stats()`, `draw()`, `drawExternal(snapshot)`, `perf()`, `setRunning(bool)`.
  * `stats()` includes `particles`, `stepsPerSec`, `lsDetachedFrac` (limestone not connected through intact limestone bonds to limestone that touches the main basalt cluster), `lsMeanUplift`, `lsMaxUplift`, `overturnFrac` (fraction of top/bottom marker pairs that are inverted by more than 120°), `overturnFracCoherent`, `capTiltDeg`, `lsMeanExhum` (rise above the deepest point reached), `lsInWedgeFrac`, `lsSubductedFrac`, `basaltSubductedFrac`, `backstopUplift`, `brokenBonds`.
* **URL flags**: `?sync=1`, `?r0=`, `?seed=`, `?preset=akiyoshi`, `?autoplay=1`, `?view=x0,x1,y0,y1`.
* **`test.js`** commands: `run`, `multi`, `sweep` (2 parallel Node processes), `shots`, `browser`, `perf`, `ui`.

**Default parameters** (also the sweep base): r0 1, plateSpeed 1, sed 12, μ_dec 0.15, μ_plate 0.4, μ_int 0.5, μ_wall 0.8. Bond strengths: sediment 25, chert 60, basalt 400, limestone 300, LS–B 30. Lid load 5000, gap 5, piston on.

## Experiment 1: wedge without a seamount (sanity check)

* A new wedge grows seaward of the old one. Breakage concentrates along the décollement and in a 30–60-unit frontal zone. The chert row subducts beneath the backstop. See `shots/01`.
* Thrusting shows as pop-ups and steps in the surface and marker bands. It is **not** a crisp imbricate stack. Raising sediment cohesion to 80–100 gives somewhat sharper slices (exploratory run).
* The limit is resolution: the incoming layer is only about 7–9 particle rows thick. Published DEM wedges use roughly 15–30 rows.
* Weak cohesion (sediment strength 1.5–5) gave fully diffuse bond failure.

## Experiment 2: parameter sweep with the seamount

* 51 runs, each 700 units of plate travel (the seamount enters at about 150; post-seamount accretion runs to 700). One parameter changed at a time, 3 seeds each. Raw data: `results/main.json`, `results/guided.json`.
* About 25 earlier exploratory runs led to the final setup (see Known problems).

| run set | changed parameter(s) | LS–B bonds broken | lsDetachedFrac | LS subducted | final lsMeanUplift per seed [H] | max exhumation, mean [H] | max cap tilt [°] | max overturn (coherent pairs) | basalt subducted | detach + in wedge + uplift>0 | overturn ≥50% |
|---|---|---|---|---|---|---|---|---|---|---|---|
| base | (defaults) | 1.00 | 0.98 | 0.00 | +0.87 / -0.71 / +0.54 | 1.6 | 33 | 0.00 | 0.17 | 2/3 | 0/3 |
| muDec0.08 | muDec=0.08 | 1.00 | 0.96 | 0.00 | +0.78 / +1.24 / -0.46 | 2.0 | 38 | 0.00 | 0.17 | 2/3 | 0/3 |
| muDec0.30 | muDec=0.3 | 1.00 | 0.99 | 0.00 | +0.88 / -0.14 / +0.97 | 1.7 | 28 | 0.00 | 0.17 | 2/3 | 0/3 |
| LB5 | bondLB=5 | 1.00 | 0.91 | 0.00 | +1.18 / +0.63 / -0.72 | 1.8 | 32 | 0.00 | 0.15 | 2/3 | 0/3 |
| LB300 | bondLB=300 | 0.07 | 0.12 | 0.00 | -0.88 / -0.93 / -0.65 | 0.2 | 23 | 0.00 | 0.16 | 0/3 | 0/3 |
| sed6 | sed=6 | 1.00 | 0.63 | 0.00 | -0.82 / -0.96 / -1.15 | 0.5 | 44 | 0.00 | 0.19 | 0/3 | 0/3 |
| sed18 | sed=18 | 1.00 | 1.00 | 0.00 | +1.68 / +1.32 / +2.36 | 2.9 | 34 | 0.00 | 0.18 | 3/3 | 0/3 |
| v0.5 | plateSpeed=0.5 | 1.00 | 0.99 | 0.00 | +0.44 / +1.19 / -0.48 | 1.7 | 32 | 0.00 | 0.17 | 2/3 | 0/3 |
| v2 | plateSpeed=2 | 1.00 | 0.99 | 0.00 | +0.73 / +0.51 / +0.24 | 1.8 | 36 | 0.00 | 0.18 | 3/3 | 0/3 |
| kinematicSM | smKinematic=1 (rigid seamount rides the plate) | 1.00 | 0.00 | 1.00 | – / – / -2.76 | 0.1 | 112 | 0.03 | 1.00 | 0/3 | 0/3 |
| bas1500 | bondBas=1500 | 1.00 | 0.96 | 0.00 | +0.21 / -0.16 / -0.46 | 1.9 | 49 | 0.00 | 0.19 | 1/3 | 0/3 |
| smoothWall0.3 | muWall=0.3 | 1.00 | 0.86 | 0.00 | -0.23 / +0.02 / -0.89 | 1.2 | 40 | 0.00 | 0.19 | 1/3 | 0/3 |
| G_splay450 | splayAt=450 (guided) | 1.00 | 0.97 | 0.00 | +1.73 / -0.30 / +0.75 | 2.2 | 33 | 0.00 | 0.17 | 2/3 | 0/3 |
| G_sed18_splay450 | sed=18, splayAt=450 (guided) | 1.00 | 1.00 | 0.00 | +2.54 / +2.52 / +3.04 | 4.1 | 34 | 0.00 | 0.18 | 3/3 | 0/3 |
| G_LB1000 | bondLB=1000 | 0.00 | 0.06 | 0.00 | -1.11 / -0.93 / -1.21 | 0.1 | 32 | 0.00 | 0.16 | 0/3 | 0/3 |
| G_softLS60 | bondLs=60 (ductile cap) | 1.00 | 0.85 | 0.00 | -0.77 / -0.04 / -0.91 | 0.9 | 91 | 0.27 | 0.16 | 0/3 | 0/3 |
| G_softLS60_LB1000 | bondLs=60, bondLB=1000 | 0.00 | 0.74 | 0.00 | -1.15 / -1.02 / -1.25 | 0.4 | 92 | 0.18 | 0.17 | 0/3 | 0/3 |

**What controls the outcome:**

* **Sediment supply** is the strongest lever. sed 6 → 0/3 uplift; sed 12 → 2/3 (mean +0.23 H); sed 18 → 3/3 (mean +1.79 H). More underplated material goes beneath the cap.
* **LS–B bond strength** is a threshold between 30 and 300: below it the cap always shears off, above it never.
* **μ_dec (0.08–0.30) and plate speed (0.5–2)** change the sign of uplift from seed to seed but not the counts (2/3 to 3/3). Speed 2 behaves like 0.5, so inertia is not dominant at speed 1.
* **Rigid seamount** (kinematic basalt): the seamount lifts the backstop lid by 13 units. The stripped cap travels in its lee into the opened channel and is lost (cap subducted 1.00).
* **Deformable seamount**: always decapitated at its base and accreted; it then acts as a secondary buttress.
* **Rough backstop roof** (μ_wall 0.8 vs 0.3) is needed to keep the cap out of the channel.
* **Overturn** never emerged. The cap stays upright (tilt ≤ 49°) whenever it stays coherent. A soft cap (limestone strength 60) bends to about 90° but breaks up.
  * In one exploratory run (rigid seamount, LS–B 1000, smooth wall, no piston), 55–67 % of the *still-coherent* pairs inverted, but those were at most 30 % of all pairs (16 % of all pairs inverted) and the cap was subducted soon after.

**Best preset ("Akiyoshi preset" button)**: sed 18, μ_dec 0.15, LS–B 30, speed 1, guided splay at travel 450.

* Emergent-only best: sed 18 (3/3 detach + uplift, mean +1.8 H).
* With the splay: 3/3, +2.5 to +3.0 H; maximum exhumation 3.7–4.3 H; cap stays coherent and upright (tilt 7–34°).
* No preset overturns the cap.

## Experiment 3: performance

Headless Chrome, CPU-only (SwiftShader), 2 cores. Treat these as pessimistic numbers for an iPad. "Particles" includes the 692 kinematic plate disks.

| r0 | particles | sync steps/s | ms/step | draw ms | substeps per frame at 30 fps | plate travel/s | full 700-unit scenario | worker steps/s (main thread fps) |
|---|---|---|---|---|---|---|---|---|
| 1.4 | 2,482 | 4,020 | 0.25 | 0.9 | 129 | 35 | 20 s | 3,323 (60) |
| 1.2 | 3,200 | 2,243 | 0.45 | 1.3 | 71 | 17 | 42 s | 2,410 (60) |
| **1.0** | **4,591** | **1,789** | **0.56** | **1.5** | **56** | **11** | **63 s** | 1,443 (60) |
| 0.85 | 5,999 | 1,306 | 0.77 | 2.0 | 40 | 6.9 | 101 s | 948 (60) |
| 0.7 | 8,668 | 838 | 1.19 | 1.9 | 26 | 3.7 | 191 s | 697 (53) |

* **Recommended size: 4,000–6,000 particles.** That gives 30 fps with 40–56 substeps per frame and a 1–2 minute scenario.
* 8,700 particles still holds 30 fps, but the story then takes about 3 minutes here.
* 1,748 of the 4,601 particles (38 %) are off-screen: 1,399 in the incoming sheet beyond x = 430 plus 349 plate disks. Streaming sediment in at the piston would remove most of them, roughly −35 % cost.
* In Node, during the sweeps (2 jobs on 2 cores): about 2,300 steps/s at 4,600 particles.
* Not yet measured on a real iPad.

## Screenshots (`shots/`)

1. `01_exp1_no_seamount_wedge.png`: sanity check at travel 250/450. A new wedge grows; active faults run along the décollement and the front.
2. `02_base_emergent_sequence.png`: defaults, seed 1.
   * Travel 250: cap sheared off at the deformation front.
   * Travel 450: seamount accreted at the toe.
   * Travel 700: cap lifted +0.87 H on underplated chert and trench fill.
3. `03_best_sed18_guided_splay_sequence.png`: Akiyoshi preset.
   * Travel 450: weakened splay band (dark) beneath the cap.
   * Travel 560: cap rides up the splay.
   * Travel 700: +2.54 H, upright, just below the surface.
4. `04_kinematic_seamount_cap_lost.png`: rigid seamount. The lid is lifted, the cap is dragged into the channel in the seamount's lee, then subducted.
5. `05_LB300_vs_softcap.png`: with LS–B 300 the cap never detaches; with a soft limestone cap it fragments and tilts to about 90° without coherent overturn.
6. `06_ui_worker_mode_1180x820.png`: the UI at iPad-landscape size in worker mode (5,647 particles, 1,012 steps/s, 56–60 fps).

## Known problems / caveats

1. **The rigid backstop is the biggest artefact.** Anything that gets beneath the lid cannot rise again, and the seamount can only pass by lifting the whole lid. A real forearc is deformable; a bonded, deformable backstop would cost an estimated +1,500 particles (not tested).
2. **Without the piston the model stalls.**
   * The cohesive finite incoming sheet stops once the wedge resists more than its total basal drag (μ_dec 0.15 row); the plate then slides beneath it.
   * This happened in 4–6 exploratory runs and was fixed by the piston, which stands in for an infinite plate. The piston stops at travel 620, so runs end at about 700.
3. **Initial loading of the pre-built wedge** breaks 13 % of all bonds diffusely in the first 6 travel units (45 % with sediment bond strength 5). Sediment bonds fail at about 0.2–1 % strain. This is why the fault tint shows *recent* breaks only.
4. **Resolution**:
   * The cap is 74 particles (about 4.5 rows), so the overturn metric is coarse.
   * Crisp imbricate thrusts need 2–4× more particles.
   * Remnants of the initial hex packing are visible in the old wedge.
5. **Seed sensitivity**: with sed ≤ 12 the sign of uplift flips between seeds for most settings. Only sed 18 (with or without the splay) and speed 2 gave 3/3.
6. **Uplift path**: emergent uplift comes from underplating and duplexing under the cap, not from a discrete OOST. The splay "OOST" is prescribed: it is triggered at travel 450 and placed 4 units under the cap's seaward edge, dipping 30°.
7. **Metrics**:
   * Detachment uses connectivity to the largest basalt cluster; small basalt fragments travelling with the cap are ignored.
   * Overturn uses pairs of top-layer and bottom-layer particles that started about 0.35–1 H apart vertically.
8. The wide, low domain uses only about 35 % of an iPad screen's height; the full build needs a camera/zoom.

## Recommendation for the full build: (b) guided physics (a hybrid)

1. **Keep DEM, emergent, for the wedge and for step (1).**
   * Accretion, active faults, cap shear-off (LS–B bonds fully broken in 33/33 runs with LS–B ≤ 30; cap separated in 29) and underplating all come out of the physics.
   * Boundary conditions to keep: thick trench fill (sed ≥ 18), the piston (or streaming inflow), a rough backstop roof (μ_wall ≥ 0.8), 4,000–6,000 particles in a worker.
2. **Step (2), uplift: guided.**
   * Use a time- or position-triggered pre-weakened splay (OOST) zone: unbonded, μ 0.08, 1.6 r0 wide, dip 30°, rooted 4 units beneath the detached cap.
   * This is already implemented (`splayAt`). It raised mean uplift from +1.8 to +2.7 H (sed 18, 3/3 seeds) and from +0.2 to +0.7 H (sed 12).
   * Trigger it on cap state (detached and x < 160) rather than at a fixed travel, so it works for every seed.
3. **Step (3), overturn: scripted.** 0/51 emergent runs overturned.
   * When the cap is detached and in the wedge, freeze it into a rigid body.
   * Drive a prescribed 120–180° roll about its seaward edge over about 50 travel units while the wedge DEM keeps running around it.
   * Then hand it back to the DEM. The marker sub-layers will show the inversion.
4. **"Basalt subducts, limestone stays": choose by script.** Either accept the emergent outcome (seamount and cap both accreted, which fits greenstone under the Akiyoshi limestone), or make the basalt kinematic *and* add a scripted knife at the backstop toe that holds the cap back. Without the knife a kinematic seamount took the cap down in 3/3 runs.
5. **Not (a), pure emergent**: it gives cut-off reliably, uplift only 18/36 times with modest amounts, and no overturn.
6. **Not (c), pure animation**: steps (1) and (2) already work as live physics and are the interactive "sandbox" value.

**Rough remaining effort** for a guided iPad build:

* Overturn script, state-based splay trigger, deformable or compliant backstop: about 2–3 days.
* iPad device tuning, camera/zoom, streaming inflow: about 1–2 days.
* Narration, labels, Japanese/English: about 2 days.
