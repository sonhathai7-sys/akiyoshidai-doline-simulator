// gsi-dem.js - load GSI (国土地理院) elevation PNG tiles at runtime and build a square heightmap.
// ES module, no dependencies. Works in browsers (and in tests with a stubbed network).
// Attribution required when tiles are loaded live: 出典：国土地理院（地理院タイル）
// https://maps.gsi.go.jp/development/ichiran.html

export const ATTRIBUTION_TEXT = '出典：国土地理院（地理院タイル）';
export const ATTRIBUTION_URL = 'https://maps.gsi.go.jp/development/ichiran.html';
export const TILE_SIZE = 256;

// dataset -> { url template, max zoom }. dem_png = DEM10B (z<=14); dem5a_png = DEM5A (z<=15, partial coverage).
export const DATASETS = {
  dem_png:   { url: 'https://cyberjapandata.gsi.go.jp/xyz/dem_png/{z}/{x}/{y}.png',   maxZoom: 14 },
  dem5a_png: { url: 'https://cyberjapandata.gsi.go.jp/xyz/dem5a_png/{z}/{x}/{y}.png', maxZoom: 15 },
  dem5b_png: { url: 'https://cyberjapandata.gsi.go.jp/xyz/dem5b_png/{z}/{x}/{y}.png', maxZoom: 15 },
  dem1a_png: { url: 'https://cyberjapandata.gsi.go.jp/xyz/dem1a_png/{z}/{x}/{y}.png', maxZoom: 17 },
};

export const AKIYOSHIDAI_CENTER = { lon: 131.30, lat: 34.25 };

// ---------- tile math (Web Mercator, XYZ) ----------
export function lonLatToTile(lon, lat, z) {
  const n = 2 ** z;
  const x = ((lon + 180) / 360) * n;
  const latR = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * n;
  return { x, y, tx: Math.floor(x), ty: Math.floor(y) }; // x,y fractional tile coords
}
export function tileToLonLat(x, y, z) { // NW corner of (fractional) tile coords
  const n = 2 ** z;
  const lon = (x / n) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  return { lon, lat };
}
export function tileBounds(tx, ty, z) {
  const nw = tileToLonLat(tx, ty, z), se = tileToLonLat(tx + 1, ty + 1, z);
  return { west: nw.lon, north: nw.lat, east: se.lon, south: se.lat };
}
export function tilesForBBox({ west, south, east, north }, z) {
  const a = lonLatToTile(west, north, z), b = lonLatToTile(east, south, z);
  return { x0: a.tx, x1: b.tx, y0: a.ty, y1: b.ty, count: (b.tx - a.tx + 1) * (b.ty - a.ty + 1) };
}
export function metresPerPixelAt(lat, z) { // native metres per tile pixel
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
}
// A square (in metres) bbox of side `sideKm` centred on lon/lat.
export function squareBBox(lon, lat, sideKm) {
  const h = (sideKm * 1000) / 2;
  const dLat = (h / 6371008.8) * (180 / Math.PI);
  const dLon = dLat / Math.cos((lat * Math.PI) / 180);
  return { west: lon - dLon, east: lon + dLon, south: lat - dLat, north: lat + dLat };
}
function bboxMetres({ west, south, east, north }) {
  const R = 6371008.8, midLat = ((south + north) / 2) * Math.PI / 180;
  return { w: ((east - west) * Math.PI / 180) * R * Math.cos(midLat), h: ((north - south) * Math.PI / 180) * R };
}

// ---------- decoding ----------
// x = 2^16 R + 2^8 G + B ; x < 2^23: h = x*0.01 ; x == 2^23: NA ; x > 2^23: h = (x - 2^24)*0.01
// (GSI page https://maps.gsi.go.jp/development/demtile.html; superscripts are lost in its plain text.)
export function decodeElevation(r, g, b) {
  const x = r * 65536 + g * 256 + b;
  if (x === 8388608) return NaN;
  return (x < 8388608 ? x : x - 16777216) * 0.01;
}
// tile pixels (RGBA Uint8ClampedArray, 256x256) -> Float32Array(65536) with NaN for no-data
export function decodeTileRGBA(rgba) {
  const out = new Float32Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) {
    // alpha 0 means no tile content (transparent) -> no-data
    out[i] = rgba[i * 4 + 3] === 0 ? NaN : decodeElevation(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
  }
  return out;
}

function loadImage(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const t = setTimeout(() => { img.src = ''; reject(new Error('timeout ' + url)); }, timeoutMs);
    img.onload = () => { clearTimeout(t); resolve(img); };
    img.onerror = () => { clearTimeout(t); reject(new Error('load failed ' + url)); };
    img.src = url;
  });
}
function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}
async function fetchTile(template, z, x, y, timeoutMs) {
  const url = template.replace('{z}', z).replace('{x}', x).replace('{y}', y);
  let img;
  try { img = await loadImage(url, timeoutMs); }
  catch (e) { return { data: null, error: e.message }; } // 404 = outside coverage; treat as no-data
  const c = makeCanvas(TILE_SIZE, TILE_SIZE);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  try { return { data: decodeTileRGBA(ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data) }; }
  catch (e) { throw new Error('canvas tainted (CORS?) ' + url); } // SecurityError -> caller falls back
}

// ---------- no-data fill: iterative neighbour averaging ----------
export function fillNoData(h, w, hh, maxIter = 200) {
  let remaining = 0;
  for (let i = 0; i < h.length; i++) if (Number.isNaN(h[i])) remaining++;
  if (remaining === h.length) return false; // nothing to fill from
  for (let it = 0; it < maxIter && remaining > 0; it++) {
    const upd = [];
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!Number.isNaN(h[i])) continue;
      let s = 0, n = 0;
      if (x > 0 && !Number.isNaN(h[i - 1])) { s += h[i - 1]; n++; }
      if (x < w - 1 && !Number.isNaN(h[i + 1])) { s += h[i + 1]; n++; }
      if (y > 0 && !Number.isNaN(h[i - w])) { s += h[i - w]; n++; }
      if (y < hh - 1 && !Number.isNaN(h[i + w])) { s += h[i + w]; n++; }
      if (n) upd.push(i, s / n);
    }
    for (let k = 0; k < upd.length; k += 2) h[upd[k]] = upd[k + 1];
    remaining -= upd.length / 2;
    if (!upd.length) break;
  }
  return true;
}

// ---------- main loader ----------
// opts: {west,south,east,north,size=512,zoom=14,dataset='dem_png',timeoutMs=15000,concurrency=6,onProgress}
// returns {heights: Float32Array(size*size, row 0 = north), min, max, metresPerPixel (E-W), metresPerPixelX, metresPerPixelY,
//          bbox, size, attribution, attributionUrl, source:'gsi', tiles:{count,loaded,missing}, dataset, zoom}
export async function loadHeightmap(opts) {
  const { west, south, east, north } = opts;
  const size = opts.size || 512, dataset = opts.dataset || 'dem_png';
  const ds = DATASETS[dataset]; if (!ds) throw new Error('unknown dataset ' + dataset);
  const zoom = Math.min(opts.zoom ?? ds.maxZoom, ds.maxZoom);
  const timeoutMs = opts.timeoutMs || 15000, conc = opts.concurrency || 6;
  const { x0, x1, y0, y1, count } = tilesForBBox({ west, south, east, north }, zoom);
  const W = (x1 - x0 + 1) * TILE_SIZE, H = (y1 - y0 + 1) * TILE_SIZE;
  const mosaic = new Float32Array(W * H).fill(NaN);

  const jobs = [];
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) jobs.push({ tx, ty });
  let loaded = 0, missing = 0, done = 0, next = 0;
  async function worker() {
    while (next < jobs.length) {
      const { tx, ty } = jobs[next++];
      const r = await fetchTile(ds.url, zoom, tx, ty, timeoutMs);
      if (r.data) {
        loaded++;
        const ox = (tx - x0) * TILE_SIZE, oy = (ty - y0) * TILE_SIZE;
        for (let row = 0; row < TILE_SIZE; row++) mosaic.set(r.data.subarray(row * TILE_SIZE, (row + 1) * TILE_SIZE), (oy + row) * W + ox);
      } else missing++;
      if (opts.onProgress) opts.onProgress(++done, jobs.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(conc, jobs.length) }, worker));
  if (loaded === 0) throw new Error('no GSI tiles could be loaded');

  if (!fillNoData(mosaic, W, H)) throw new Error('all tiles empty');

  // resample mosaic -> size x size (bilinear). Output pixel centre -> lon/lat (linear in lon, Mercator in lat) -> mosaic pixel.
  const a = lonLatToTile(west, north, zoom), b = lonLatToTile(east, south, zoom);
  const px0 = (a.x - x0) * TILE_SIZE, py0 = (a.y - y0) * TILE_SIZE;
  const pw = (b.x - a.x) * TILE_SIZE, ph = (b.y - a.y) * TILE_SIZE;
  const heights = new Float32Array(size * size);
  let min = Infinity, max = -Infinity;
  for (let j = 0; j < size; j++) {
    const fy = Math.min(H - 1.001, Math.max(0, py0 + ((j + 0.5) / size) * ph - 0.5)), iy = Math.floor(fy), ty_ = fy - iy;
    for (let i = 0; i < size; i++) {
      const fx = Math.min(W - 1.001, Math.max(0, px0 + ((i + 0.5) / size) * pw - 0.5)), ix = Math.floor(fx), tx_ = fx - ix;
      const o = iy * W + ix;
      const v = (mosaic[o] * (1 - tx_) + mosaic[o + 1] * tx_) * (1 - ty_) + (mosaic[o + W] * (1 - tx_) + mosaic[o + W + 1] * tx_) * ty_;
      heights[j * size + i] = v;
      if (v < min) min = v; if (v > max) max = v;
    }
  }
  const m = bboxMetres({ west, south, east, north });
  return {
    heights, min, max, size,
    metresPerPixel: m.w / size, metresPerPixelX: m.w / size, metresPerPixelY: m.h / size,
    bbox: { west, south, east, north }, source: 'gsi', dataset, zoom,
    tiles: { count, loaded, missing },
    attribution: ATTRIBUTION_TEXT, attributionUrl: ATTRIBUTION_URL,
  };
}

// ---------- synthetic fallback (same return shape) ----------
// Karst-plateau-like terrain: rolling plateau ~200-400 m with doline pits and a rim. Deterministic (seeded).
export function syntheticHeightmap(opts = {}) {
  const size = opts.size || 512;
  const bbox = { west: opts.west ?? 131.20, south: opts.south ?? 34.20, east: opts.east ?? 131.40, north: opts.north ?? 34.30 };
  let s = (opts.seed ?? 12345) >>> 0;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + 1442695041) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return (h ^ (h >>> 16)) / 4294967296; };
  const sm = (t) => t * t * (3 - 2 * t);
  const vnoise = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = sm(x - xi), fy = sm(y - yi);
    return (hash(xi, yi) * (1 - fx) + hash(xi + 1, yi) * fx) * (1 - fy) + (hash(xi, yi + 1) * (1 - fx) + hash(xi + 1, yi + 1) * fx) * fy; };
  const dolines = Array.from({ length: 90 }, () => ({ x: rnd(), y: rnd(), r: 0.012 + rnd() * 0.03, d: 10 + rnd() * 35 }));
  const heights = new Float32Array(size * size);
  let min = Infinity, max = -Infinity;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / (size - 1), v = j / (size - 1);
    const dx = u - 0.5, dy = v - 0.5, rr = Math.sqrt(dx * dx * 1.0 + dy * dy * 1.4);
    let h = 120 + 260 * (1 - sm(Math.min(1, Math.max(0, (rr - 0.28) / 0.22)))); // plateau with sloping edge
    h += 25 * vnoise(u * 8, v * 8) + 12 * vnoise(u * 24, v * 24) + 5 * vnoise(u * 64, v * 64);
    if (rr < 0.45) for (const d of dolines) { const q = Math.hypot(u - d.x, v - d.y) / d.r; if (q < 1) h -= d.d * (1 - q * q) ** 2; }
    heights[j * size + i] = h; if (h < min) min = h; if (h > max) max = h;
  }
  const m = bboxMetres(bbox);
  return { heights, min, max, size, metresPerPixel: m.w / size, metresPerPixelX: m.w / size, metresPerPixelY: m.h / size,
    bbox, source: 'synthetic', dataset: null, zoom: null, tiles: { count: 0, loaded: 0, missing: 0 },
    attribution: 'Synthetic terrain (not real data)', attributionUrl: null };
}

// Try GSI, fall back to synthetic. Returns the heightmap plus `fallbackReason` when synthetic.
export async function loadHeightmapOrFallback(opts) {
  try { return await loadHeightmap(opts); }
  catch (e) { const h = syntheticHeightmap(opts); h.fallbackReason = String(e.message || e); return h; }
}
