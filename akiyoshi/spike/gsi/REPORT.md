# GSI DEM runtime loading spike (Akiyoshidai)

Date: 2026-12-18. Files: `gsi-dem.js`, `index.html`, `test/run.js`, `shot.png`.

## 1. Facts and sources

| Fact | Value | Source |
|---|---|---|
| Tile URL, DEM10B PNG | `https://cyberjapandata.gsi.go.jp/xyz/dem_png/{z}/{x}/{y}.png`, zoom 1-14 | https://maps.gsi.go.jp/development/ichiran.html (section 標高タイル（基盤地図情報数値標高モデル）) |
| DEM5A / 5B / 5C PNG | `.../xyz/dem5a_png/...` (also dem5b_png, dem5c_png), zoom 1-15 | same |
| DEM1A PNG | `.../xyz/dem1a_png/...`, zoom 1-17 | same |
| Global map (fallback) | `.../xyz/demgm_png/...`, zoom 0-8 | same |
| Text tiles (`dem/`, `dem5a/`, `dem5b/` `.txt`) | no longer updated since Oct 2024 (令和6年10月): use PNG | same |
| PNG tile format | 24-bit PNG, 256x256, same tile/pixel grid as map tiles | https://maps.gsi.go.jp/development/demtile.html |
| Decoding | x = 2^16 R + 2^8 G + B; x < 2^23: h = x*u; x = 2^23: no data; x > 2^23: h = (x - 2^24)*u; u = 0.01 m | same |
| No-data pixel | (R,G,B) = (128,0,0) | same |
| Live-loading terms | Real-time loading from GSI servers needs no application, only attribution ("国土地理院" or "地理院タイル") with a link to https://maps.gsi.go.jp/development/ichiran.html. Baked/processed redistribution of 基本測量成果 may need a procedure under the 測量法. | ichiran.html sections 1-2 |
| General terms | 国土地理院コンテンツ利用規約 https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html | ichiran.html |

Caveat on decoding: the demtile.html page text, as retrieved through a summarising fetch, showed the powers of two flattened ("216R + 28G + B", "223", "224"). I read them as 2^16, 2^8, 2^23, 2^24. This is consistent with no-data being (128,0,0) = 2^23 and with the known "multiply by 10 / negative via 2^24" convention. It was not re-checked against the raw page HTML. The code implements the 2^n reading and the unit tests pass for it (0 m, 123.45 m, -0.10 m, -10 m, no-data).

Dataset coverage question (not verified): DEM5A/5B/5C have gaps; DEM10B (`dem_png`) covers all of Japan. Whether DEM5A (or DEM1A) covers all of the Akiyoshidai box was not checked. Missing tiles return 404 (the loader counts them as `missing` and fills from neighbours).

## 2. CORS status: NOT VERIFIED

- `curl -sI -H "Origin: ..." https://cyberjapandata.gsi.go.jp/xyz/dem_png/...` was refused by the sandbox proxy (HTTP 403, host not allowed). Nothing else was tried.
- Web search: no official GSI statement about `Access-Control-Allow-Origin` found. Indirect evidence only: a Zenn article (https://zenn.dev/shi_works/articles/6f50506d5bc3b0) loads `dem_png` tiles into a canvas with `crossOrigin` set and calls `getImageData`, and https://zenn.dev/mierune/articles/e2b68ede6736a3 uses the same URL as a MapLibre `raster-dem` source (which also reads pixels). Neither discusses CORS, so this is suggestive, not proof.
- To check on a real device: open the deployed page and look at the readout. `source: gsi` means CORS works. `source: synthetic (fallback: ...)` means it failed. In DevTools Network, look at a tile request: response header `access-control-allow-origin: *` (or the page origin) must be present, and the console must not show "tainted canvas" / CORS errors. Or run `curl -sI -H "Origin: https://USER.github.io" <tile url>` from any normal machine.
- If CORS turns out to be missing, `getImageData` fails; the loader then falls back to synthetic. A no-baked-data alternative would be hard (WebGL texImage2D also needs CORS-clean images). The licensing-compatible workaround would be a tiny own proxy, which would need checking against GSI terms.

## 3. What was verified here (headless Chrome, stubbed network)

- Decoding of hand-made values: 0 m, 123.45 m, -0.10 m, -10 m, and no-data -> NaN: pass.
- Full pipeline with 121 stubbed PNG tiles (served with a CORS header, including a 20x20 px no-data patch in every tile): all tiles stitched, no-data filled, 512x512 output with plausible min/max, hillshade drawn, attribution link shown (`shot.png`): pass.
- All requests aborted -> synthetic fallback with the same return shape and a visible fallbackReason: pass.
- NOT tested: a response lacking the CORS header (Playwright `route.fulfill` adds ACAO automatically, so it cannot be simulated), real GSI data, real tile coverage, real elevations of Akiyoshidai. The screenshot shows a synthetic sinusoidal field encoded as tiles, not the actual plateau.

## 4. Dataset / zoom for a ~20 km box at 512x512

- Recommended: `dem_png` (DEM10B), zoom 14 (its maximum). Native tile pixel = 7.90 m at lat 34.25. Zoom 14 is already finer than the 10 m source grid is meaningful, and 512 px over 20 km is 39 m/px, so zoom 13 (15.8 m/px native, 18 tiles) would also suffice for a 512 grid and is cheaper. Zoom 13 for the 20x11 km bbox; zoom 14 gives 4x the tiles with no real gain at 512 output.
- 20 km square box (`squareBBox(131.30, 34.25, 20)`): z14 = 121 tiles (11x11), z13 = about 36 tiles, output 39.06 m/px (E-W and N-S).
- The stated plateau box (34.20-34.30 N, 131.20-131.40 E, about 18.4 x 11.1 km): z14 = 60 tiles (10x6), z13 = 18 tiles, z15 = 228 tiles. Resampled to 512x512 this is about 36 m/px E-W and 22 m/px N-S, so non-square in metres; use `squareBBox` for an isotropic grid.
- For finer detail (dolines are tens of metres across), use a smaller box, e.g. 5 km at 512 = 9.8 m/px with `dem5a_png` zoom 15 (3.95 m native), if coverage exists. 20 km at 512 px is too coarse to show individual dolines.
- Tile count is the main network cost: about 5-30 KB per tile; the loader fetches 6 in parallel with a 15 s timeout.

## 5. Attribution

Visible text: `出典：国土地理院（地理院タイル）` linked to https://maps.gsi.go.jp/development/ichiran.html (already in `index.html`; constants exported from `gsi-dem.js`). Show it whenever source is `gsi`; the page text for fallback says the terrain is synthetic.

## 6. Licensing notes

- Design is runtime fetch only; no DEM file is committed or shipped. The test PNGs are generated in memory at test time and are not saved.
- Do not cache/bake the tiles into the repo or release them as a dataset without checking GSI's procedure for 基本測量成果 (測量法). Browser HTTP cache is fine.
- Keep request volume reasonable (cache the resulting heightmap in memory or IndexedDB per session, do not refetch on every run).

## 7. Plugging into a WebGL heightfield simulator

`loadHeightmap` returns `heights` (Float32Array size*size, row 0 = north, metres above sea level), `min`, `max`, `metresPerPixelX/Y`, `bbox`.
- Upload as an `R32F` texture (needs `EXT_color_buffer_float` for render targets; on iPad Safari prefer `RGBA16F`/half-float or pack into RGBA8 if float render targets are unavailable) as the initial ground height field.
- Convert to simulator units: `h_sim = (h - min) * s` with horizontal scale `s = 1 / metresPerPixelX` if the sim uses 1 cell = 1 unit, then apply vertical exaggeration (karst relief is gentle: plateau about 200-400 m over 20 km; use 2x-5x for visibility). Keep metres-per-cell in a uniform so physics (slope, flow, dissolution rates) stays in real units.
- Sim grid should equal `size` (512) or a power-of-two downsample; for a 20 km box one cell is 39 m. Dolines would need a nested higher-resolution inset (a small box re-fetched at z15) to be physical.
- The `syntheticHeightmap` fallback has the same shape so simulator code needs no branches.

## Open questions

1. Does cyberjapandata.gsi.go.jp send `Access-Control-Allow-Origin` for dem_png tiles (to be checked from a real browser on the GitHub Pages deployment, including iPad Safari)?
2. Does DEM5A/DEM1A cover all of Akiyoshidai (decides whether finer insets are possible)?
3. Raw HTML re-check of the decoding formula's powers of two.
