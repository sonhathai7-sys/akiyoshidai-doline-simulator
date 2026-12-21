# Phase 1 build notes: app shell and chapters 1–2

Date: 2026-12-18. Folder: `app/`. No build step, no libraries, system fonts only. ES modules with relative imports, so the same folder works on GitHub Pages and as a claude.ai artifact published from files.

## What was built

| File | Role |
|---|---|
| `index.html` | Shell markup: header, clock and time transport, inset map, caption, dock (tray + tabs + mode toggle), About. `<title>` and `<meta name="claude:search">`. |
| `css/app.css` | Deep Time look: `#07090c`, serif display stack (Iowan Old Style, Palatino, Hiragino Mincho for JA), pill transport, dock groups, caption with text shadow. Rules for ≤820 px, ≤520 px, short screens, safe-area insets, `touch-action`, `prefers-reduced-motion`. |
| `js/main.js` | Boot, app state and actions, layout measurement, camera, frame loop, adaptive resolution (DPR 2 → 1.5 → 1 if frames stay slower than ~30 ms). `window.__app` for tests. |
| `js/i18n.js` | Loads `i18n/{ja,vi,en}.json`, `t(key, vars)`, locale numbers, the clock (JA `約 3億4000万 年前`, VI `340 triệu năm trước`, EN `340 million years ago`), duration phrases. |
| `js/timeline.js` | `Clock`: story timeline (beats with hold + linear run), explore time, rates 0.25×–8×, step, beat jumps. |
| `js/ui.js` | Wires DOM to actions: language (saved in `localStorage`, inside try/catch), transport, tabs (3–7 disabled, “coming soon”), Story/Explore, story panel (Back, beat dots, Next), end panel (Restart, Experiment, Next chapter / coming soon), explore panel (chapter controls + time slider), About, keyboard. |
| `js/section2d/cooling.js` | Pure: sea-floor depth, subsidence rate, lithosphere thickness. |
| `js/section2d/world.js` | Pure: plate speed, hotspot, swell, trench, the seamount’s growth and planing. |
| `js/section2d/reef.js` | Pure: SST(latitude), reef growth g(SST), routes, reef-vs-subsidence integration. |
| `js/section2d/render.js` | Canvas2D renderer of the cross-section (DPR-aware). |
| `js/chapters/ch1.js`, `ch2.js`, `index.js` | The two chapters and the registry (3–7 listed as `soon`). |
| `tests/run.js` | Headless test (see below). |
| `tests/i18n_extra.py` | Adds the 18 keys the shell needs to the three JSON files, only if missing. |

### The picture
Cross-section along the plate’s path, oriented as in the pamphlet and in `spike/dem`: ridge on the right, trench and continent on the left, plate moving left. Dark sky; layered sea (pale surface, light shafts, deep blue); purple plate with moving texture, crust band, chert layer thickening with age, motion chevrons and a warm thermal base; hot asthenosphere with flow lines dragged by the plate, ridge upwelling glow and arrows, hotspot plume with rising blobs; green basalt seamount with pillow texture, magma conduit, eruption glow, bubbles or smoke; pale limestone cap with bedding and fusulinid specks, coral tufts on top (dark crust when drowned); a magnifier lens with corals, fusulinids and fish; trench, accretionary wedge and continent at the end of chapter 2. Labels (lbl.*) are placed in the picture with leader lines, avoiding the UI and each other. Scale bar at the lower left with both vertical exaggerations.

Two vertical scales: water (and the sea floor, seamount, reef) in px per metre, rock below the sea floor in px per km measured down from the local sea floor. On tall screens the camera shows a narrower strip so shapes keep their proportions, and the inset map moves into the sky.

### Story beats (from `content/brief.md`)
- Ch1: 380 (ridge, hold) → 370 → 350 (hotspot, first eruption) → 345 (summit at the surface, island, smoke) → 340 (reef born, lens). About 53 s at 1×.
- Ch2: 340 (Panthalassa, wide view) → 320 (sinking arrow) → 300 (grow-up vs sink arrows, limestone) → 285 (lens, warm band on the map) → 270 (Hawaii-type ghost seamount drowns, life bars with ticks at 30 and 80 Myr) → 260 (trench, accretionary complex teaser). About 64 s at 1×.
- Explore: ch1 has a plate-age probe (0–100 Myr) with depth and thickness readouts; ch2 has route (Akiyoshi / Hawaii-type / Choose your own) and latitude (0–45°; moving it switches to “own” and steers from the current time on). Both have a time slider. Beat captions appear for 7 s when the time crosses a beat.

## How to run

```
cd app
python3 -m http.server 8000        # ES modules and fetch do not work from file://
# open http://localhost:8000/   (optional: ?lang=en&ch=2&mode=explore, or #ch2-explore)
```
Keys: Space play/pause, `[` `]` speed, `\` 1×, `.` step, ← → beats, 1–2 chapters, Shift+R restart.

Tests (needs node + playwright + `/usr/bin/google-chrome`; it starts its own server on a free port):
```
cd app && node tests/run.js
```

## Test results (2026-12-18)
`340 passed, 0 failed`, about 80 s on the 2-core container.
- JA, VI, EN at 1180×820 and 820×1180 with touch: no console errors; every beat of chapters 1–2 reached with the dock’s Next button and its caption shown; end panels (ch1 offers chapter 2, ch2 shows chapter 3 coming soon); tabs 3–7 disabled; explore probe at 80 Myr reads about 5,500 m; Akiyoshi alive at 261 Ma, Hawaii-type drowned at about 30 Myr, own route at 38° drowns soon after the change; About opens; no raw keys or `{placeholders}` in the UI; caption above the dock, header and clock not overlapping, transport and dock inside the window; language choice stored.
- 79 i18n keys used, all present in ja/vi/en.
- `prefers-reduced-motion` honoured (camera snaps, light shafts and plume still, no caption cross-fade).
- Screenshots (JPEG, 10, 0.95 MB) in `tests/shots/`. Also checked by eye at 1024×768 and 1366×1024.
- Render cost: about 1.5 ms of script per frame; pixel fill dominates under CPU-only SwiftShader (about 20 ms per frame at DPR 1, 64 ms at DPR 2). Not measured on a real iPad.

## Model calibration

| Quantity | Formula / constant | Value |
|---|---|---|
| Sea-floor depth | 2500 + soft-min(350·√t, 3900), p = 6 | 0 Myr 2,500 m; 30 Myr 4,413 m; 80 Myr 5,509 m; 200 Myr 6,263 m |
| Lithosphere | soft-min(2.32·√(κt), 125 km), κ = 1e-6 m²/s | 30 Myr 71 km; 80 Myr 107 km; 200 Myr 123 km |
| Plate speed | U = 50 km/Myr | trench axis at 6,200 km from the ridge |
| Hotspot | centre 1,750 km (age 35 Myr), feeds within ±250 km (350–340 Ma); swell 500 m, half-width 450 km | |
| Seamount | potential height ∝ cube root of erupted volume, summit at sea level at 345 Ma, island kept below +400 m, planed at 340 Ma; base radius 140 km | edifice 4,334 m, planed top about 100 km across |
| Sea temperature | SST = 28 − 0.0055·lat² °C | 20° → 25.8 °C, 30° → 23.1 °C |
| Reef growth | g = 1000 m/Myr · σ((SST − 25.6)/0.6), falls again above 31.5 °C | equator ≈ 980 m/Myr; 25° ≈ 150 m/Myr; 30° ≈ 14 m/Myr |
| Drowning | growth × e^(−depth/15 m); drowned below 60 m, never recovers | |
| Routes | Akiyoshi: −4 + 12·τ/80 + 3·sin(2πτ/60) (stays within ±11°); Hawaii-type: 19 + 0.42·τ | |
| **Result** | | **Akiyoshi survives 80.0 Myr, limestone ≈ 1,610 m** (brief: about 1.7 km). **Hawaii-type drowns at 30.0 Myr** (≈954 m). Constant 25° survives, 28° drowns in about 1 Myr (early subsidence is fast, about 70 m/Myr, while the swell fades). |

## Strings added to the content files
`tests/i18n_extra.py` added 18 keys to each of ja/vi/en (existing keys untouched): `ui.slower`, `ui.faster`, `ui.step`, `ui.time`, `time.span`, `lbl.scale`, `lbl.panthalassa`, `lbl.chert`, `lbl.growUp`, `lbl.sinkDown` (JA uses the pamphlet’s 「サンゴが上に成長」「プレートが沈む」), `lbl.drowned`, `lbl.accretion`, `lbl.warm`, `ch2.result.growth`, `ch2.result.sink`, `about.scale`, `about.ch1`, `about.ch2`. If the content agent regenerates the JSON files, run the script again.

## Known issues and open points
- Not yet run on a real iPad (Safari). Fonts on the test machine fall back to Noto Serif CJK / DejaVu; iPad has Iowan Old Style and Hiragino Mincho.
- My JA and VI texts for `about.*` and the new labels should get a native read. The content file’s JA `ch2.result.alive/drowned` reads 「40 百万年」; 「4000万年」 style may read better (the clock already formats that way).
- Explore shows model latitudes for the presets (illustrative; About says so). Story mode shows no latitude numbers, as the brief asks.
- The Hawaii-type seamount in ch2 beats 5–6 is a ghost drawn beside the real one (another plane), sharing the same subsidence.
- The reef model ignores outer-trench flexure; the drawn seamount base does follow the bending floor in the last beat.
- Label placement is a heuristic: on crowded frames a low-priority label can be dropped rather than overlap.
- Vertical exaggeration depends on the screen and zoom; the scale bar always shows the current factors.
- If the JSON cannot be fetched (opened from file://) the UI shows raw keys; serve over http.

## What phase 2 needs from the shell (how a chapter plugs in)
1. Write `js/chapters/chN.js` exporting an object with the contract in `js/chapters/index.js`: `id`, `start`, `end` (Ma), `exploreRate`, `beats` ([{key, at, to, secs, hold}]), `aboutKey`, `enter`, `buildControls`, `camera` (→ `{from, to, anchor?, fit?}` in km from the ridge), `stats`, and either `scene` (drawn by `render.js`) or `draw(app, info, view, ctx, dpr)` to paint the canvas itself (DEM sandbox, 3D overlay). Optional: `update`, `syncControls`, `setMode`, `inset` + `drawInset`, `waterFrac`.
2. Replace `{ id: 3, soon: true }` in `CHAPTERS` with the module; the tab, story/explore panels, captions, end panel and keyboard work without other changes.
3. Add the chapter’s keys (`ch3.b1…`, controls, About paragraph) to all three JSON files; `tests/run.js` checks that every used key exists.
4. Continuity for chapter 3: same orientation and palette as `spike/dem` (continent left, plate moving left; wedge `#d9b98a`, chert `#e8902f`, basalt `#3f8f4a`, limestone `#9ec3e6`). The end of chapter 2 already draws the trench at 6,200 km, the bending slab, trench fill and the accretionary wedge; the seamount reaches the trench’s outer slope at 260 Ma with about 1.6 km of limestone.
5. For a DEM worker or WebGL chapter: `view` gives the canvas size and safe area (`view.safe`, `view.avoid`); the transport drives `app.clock` (age in Ma) for you; the adaptive resolution lives in `main.js` (`dprCap`).

---

# Phase 2 build notes: chapter 3, the collision

Date: 2026-12-21.

| File | Role |
|---|---|
| `js/chapters/ch3.js` | The chapter: 7 beats (260 → 250 Ma), camera, labels, readouts, experiment controls, captions that follow what a live run did. |
| `js/dem/physics.js` | The model (DEM). Pure, no DOM. Rewritten from `spike/dem`; see below. |
| `js/dem/run.js`, `worker.js`, `live.js` | Physics → frames; the module worker; the live experiment (worker, or short slices on the main thread if there are no module workers). |
| `js/dem/track.js` | A recording (`Track`): Int16 positions at 1/64 unit every 4 units of travel. File format of the baked run. |
| `js/dem/story.js` | Settings of the baked run; travel ↔ years (52 units per Myr). |
| `js/dem/scene.js` | The picture: sea, plate, volcano, rock, marks, labels. Uses `renderer.kit` from `section2d/render.js`. |
| `js/dem/rocks.js` | WebGL2: draws the grains as continuous bedded rock, and active faults as pale lines (shear rate of the velocity field). Falls back to disks in Canvas2D. |
| `data/ch3-story.json` | The baked run (3.8 MB, 1.2 MB gzipped). `node tools/bake.mjs` makes it. **Bake again after any change to `physics.js`.** |
| `tests/i18n_ch3.py` | Source of chapter 3's strings; writes them into the three JSON files. |
| `tests/collision.mjs` | Outcomes of the experiment settings over several seeds (slow). |

Shell changes: `exploreCaption` (optional) in the chapter contract; `renderer.kit`; `app.frameAvg`; `#ctrls{display:contents}` so controls and the time slider share rows; `text-wrap:balance` on captions.

## The model
Units: 1 = one grain radius, gravity = density = 1. About 3,400 grains at the start, 5,500 alive at the end. x to the right is seaward.

| Part | How |
|---|---|
| Plate and volcano | One moving height-field boundary with friction, not grains. The volcano is rigid and always goes down (unless condition B stops it). Saves about 1,000 grains against the prototype. |
| Continent | Coarser, strongly bonded grains, so it bends and cracks as the volcano passes. Rough wall at the landward end above a 4-unit channel. |
| Older wedge | Starts as tilted slices, each with chert at its base (drawn starting state, not computed). |
| Incoming sheet | Chert, a weak layer, trench fill; new columns are added at x = 350, settle, then harden. |
| Limestone | 16.5 half-width × 10 high, with a basalt sliver at its base, glued to the volcano by breakable anchors of strength `bCap`. |
| Erosion, basin fill | Rock more than 5 units above the land is removed. After the splay forms, hollows behind the outer ridge fill with loose sediment. |

**Emerges:** scraping-off and thickening, the plate-boundary fault, the bulge over the volcano and the sinking after it, *where* the limestone is cut (depends on `bCap`), carrying down to about 45 units under the surface, the outer ridge, the new wedge seaward of a stuck volcano.

**Guided:** once the limestone is loose, the volcano is 46 units ahead and x < 105: a weak band dipping 30° under the limestone; crushed rock around it; the limestone moves as a rigid block at 0.46 × plate speed up the band and turns 175° over 170 units of travel; near sea level it is handed back to the free physics. `splay: 0` or `roll: 0` switch these off.

Why the rise is guided: with thick fill, a mid-level weak layer, or a locked plate boundary, the wedge thickened at its front and the limestone stayed deep or went on down (5 set-ups tried). This agrees with the spike.

## Baked run
Seed 1, plate speed 1 (live runs use 1.5; slower fills the space behind the rising block better). Cut at travel 183 under 28 units of rock, splay 246, turning 286–456, released 474; ends 180° turned under 12 units of cover.

## Test results (2026-12-21)
- `node tests/run.js`: 525 passed, 0 failed (about 4 min on 2 cores). Chapters 1-3 in JA/VI/EN, landscape and portrait; chapter 3 also without WebGL2, without workers, with the worker file blocked and with the recording missing.
- `node tests/collision.mjs 1,2`: 18 of 18 runs end as expected (9 settings, 2 seeds; about 7 min).

## Known issues and open points
- **Not checked against the pamphlet itself** (the PDF was not in the hand-off package). Captions follow DESIGN.md, the brief, Wakita (2023) and Wakita et al. (2018).
- Condition B is a simplification: the volcano stops; the plate goes on. The plateau or arc that causes it is not drawn, and the trench does not jump seaward.
- Not run on a real iPad. In headless Chrome without a GPU: 9–10 fps at 1180×820, live physics 10–20 units/s (1× needs 11). The clock waits if the physics is slower. If frames stay slow the rock is drawn coarser; if the physics ran slower than 8 units/s, the next run uses a higher plate speed.
- A gap can open for a moment under the limestone when it starts to turn, larger in live runs. It is drawn as plain brown rock.
- Live runs may differ slightly between browsers (chaotic system); the events are triggered by state, so outcomes hold.
- Sizes are not to scale: the volcano is far narrower than the real one, and 10 Myr of plate motion is 520 units.
