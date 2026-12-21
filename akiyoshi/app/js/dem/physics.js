// Discrete-element model (DEM) of the collision: thousands of frictional,
// bonded disks carried by a moving plate into a trench. Pure computation, no
// DOM: it runs in worker.js, in Node (tools/bake.mjs, tests) and nowhere else.
//
// Frame: x to the right is seaward, y up; the continent is on the left and the
// plate moves left at `speed` units per unit time. 1 unit = one particle
// radius, gravity and density are 1. `travel` is the distance the plate has
// moved; story time is read from it.
//
// What emerges from the contacts and bonds: scraping-off of the trench fill,
// faults (bands of broken bonds), bulging as the volcano passes, the cut
// between the limestone and the volcano, underplating, the rise of the pile.
// What is prescribed ("guided"): the volcano itself (rigid, part of the plate),
// the weak band of the giant splay fault once the limestone has been cut loose,
// and the roll that turns the limestone over. Each can be switched off.

export const SED = 0, CHERT = 1, WEDGE = 2, CONT = 3, BASALT = 4, LS = 5, DEC = 6, BASIN = 7;

export const DEFAULTS = {
  // material and numerics
  r0: 1, kn: 1500, zeta: 0.35, g: 1, gDamp: 0.02, dtFactor: 0.22, skin: 0.4,
  muInt: 0.5, muCont: 0.6, muDec: 0.12, muPlate: 0.4, muSm: 0.15, muWall: 0.5,
  bSed: 25, bChert: 60, bLs: 1500, bCont: 300,
  // what a visitor can change
  speed: 1.5,        // plate speed (units per unit time)
  sed: 14,           // thickness of the trench fill arriving on the plate
  bCap: 1000,          // strength of the join between the limestone and the volcano
  seamount: 1,
  stopAt: 0,         // >0: the volcano jams when it gets this far in (condition B)
  basin: 1,          // hollows behind the outer ridge fill with sediment
  splay: 1,          // guided: weak band of the giant splay fault
  roll: 1,           // guided: turn the limestone over while it rises
  // guided details
  splayLag: 46,      // the splay forms once the volcano is this far ahead of the limestone
  splayDip: 30, splayBelow: 3.5, splayWidth: 1.6, splayMu: 0.06,
  decAt: 1.9,        // height of the weak layer above the plate
  exit: 4,           // height of the channel through which the plate leaves the block
  erode: 5,          // rock higher than this above the land is worn away
  splayX: 105,       // ...and the limestone has been carried in to here
  lockMu: 1.0,       // friction of the old plate-boundary fault seaward of the splay's root
  arrive: 5,         // the block is let go when its top is this close to sea level
  rise: 0.46,        // speed of the limestone up the splay, as a share of the plate's speed
  crush: 34, crushMu: 0.2,             // size and friction of the crushed zone around the block
  rollDelay: 40, rollLen: 170, rollDeg: 175,
};

// Fixed geometry (units).
export const GEO = {
  XT: 185, LB: 16, DIP: 16,            // trench axis, bend length, slab dip (deg)
  XL: -30,                             // landward end of the modelled block
  XIN: 350,                            // seaward end: new sea floor is added here
  YTOP: 32, YSEA: 29.5,                // land surface, sea level
  XF: 14, XB: 62,                      // continent's front: top and toe
  XW: 195,                             // toe of the older wedge
  SM: { a: 62, c: 17, h: 19 },         // volcano: base half-width, top half-width, height
  CAP: { hw: 16.5, hb: 1.9, h: 10 },   // half-width, basalt sliver, total height
  XS0: 300,                            // where the volcano starts
};
const TAN = Math.tan(GEO.DIP * Math.PI / 180);

/** Top of the oceanic plate. */
export function plateY(x) { const z = (GEO.XT - x) / GEO.LB; return -TAN * GEO.LB * (z > 30 ? z : Math.log1p(Math.exp(z))); }
export function plateSlope(x) { const z = (GEO.XT - x) / GEO.LB; return z > 30 ? TAN : TAN / (1 + Math.exp(-z)); }
/** Volcano's height above the plate at horizontal distance u from its centre. */
export function smHeight(u) {
  const { a, c, h } = GEO.SM, q = Math.abs(u);
  if (q >= a) return 0; if (q <= c) return h;
  const t = (a - q) / (a - c);
  return h * t * t * (3 - 2 * t);
}
function smSlope(u) {
  const { a, c, h } = GEO.SM, q = Math.abs(u);
  if (q >= a || q <= c) return 0;
  const t = (a - q) / (a - c);
  return -Math.sign(u) * h * 6 * t * (1 - t) / (a - c);
}

function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function createSim(params, seed = 1) {
  const P = { ...DEFAULTS, ...params };
  const G = GEO, r0 = P.r0, rng = mulberry32(seed | 0 || 1);
  const NMAX = Math.ceil(9500 / (r0 * r0));
  const F = () => new Float64Array(NMAX);
  const x = F(), y = F(), vx = F(), vy = F(), fx = F(), fy = F(), r = F(), im = F(), m = F(), mu = F(), wUt = F(), xr = F(), yr = F();
  const mat = new Uint8Array(NMAX), alive = new Uint8Array(NMAX), st = new Uint8Array(NMAX); // st: 0 settling, 1 rock, 2 joining
  const strat = new Float32Array(NMAX), lastBrk = new Float32Array(NMAX).fill(-1e6), weak = new Uint8Array(NMAX);
  let N = 0;

  // neighbour list
  let nbS = new Int32Array(NMAX + 1), nbJ = new Int32Array(NMAX * 7), nbU = new Float64Array(NMAX * 7);
  let obS = new Int32Array(NMAX + 1), obJ = new Int32Array(NMAX * 7), obU = new Float64Array(NMAX * 7);
  const tmpJ = new Int32Array(256), cellNext = new Int32Array(NMAX);
  const rMax = 1.55 * r0, cs = 2 * r0 + P.skin * r0 + 0.01, gx0 = G.XL - 20, gy0 = -100;
  const gnx = Math.ceil((G.XIN + 40 - gx0) / cs), gny = Math.ceil((G.YTOP + 60 - gy0) / cs), cellHead = new Int32Array(gnx * gny);
  const REACH = Math.ceil((2 * rMax + P.skin * r0) / cs);

  // bonds
  let BC = NMAX * 4, bI = new Int32Array(BC), bJ = new Int32Array(BC), bD = new Float64Array(BC), bU = new Float64Array(BC), bT = new Float64Array(BC), bK = new Uint8Array(BC), nB = 0, bDead = 0;

  // cap: limestone with a sliver of basalt, glued to the volcano by anchors
  let cap = null;           // {ids, X, h, U, on, total}
  let body = null;          // rigid body while the roll is running
  let dt = 0, t = 0, travel = 0, need = true, plateDisp = 0, steps = 0, smStop = 0;
  let nextCol = 0, colK = 0, mAvg = 1;
  const ev = { stop: null, cut: null, splay: null, rollStart: null, rollEnd: null, arrive: null, gone: null };
  let splayLine = null, rootX = 1e9, muPl = 0;

  // ---- boundary look-up (plate) ----
  const lx0 = G.XL - 30, ldx = 0.1, lN = Math.ceil((G.XIN + 60 - lx0) / ldx) + 2, lY = new Float64Array(lN), lD = new Float64Array(lN);
  for (let i = 0; i < lN; i++) { lY[i] = plateY(lx0 + i * ldx); lD[i] = plateSlope(lx0 + i * ldx); }
  const yP = (xx) => { const f = (xx - lx0) / ldx, k = f < 0 ? 0 : f > lN - 2 ? lN - 2 : f | 0, a = f - k; return lY[k] + (lY[k + 1] - lY[k]) * a; };
  const dP = (xx) => { const f = (xx - lx0) / ldx, k = f < 0 ? 0 : f > lN - 1 ? lN - 1 : f | 0; return lD[k]; };
  const smX = () => G.XS0 - travel + smStop;
  const base = (xx) => yP(xx) + (P.seamount ? smHeight(xx - smX()) : 0);

  // ---- initial rock bodies ----
  const faceX = (yy) => G.XF + (G.YTOP - yy) * (G.XB - G.XF) / (G.YTOP - (plateY(G.XB) + 3));
  const sheetH = (sed) => 1.9 * r0 * 2 + sed;
  const wedgeTop = (xx) => { const x1 = G.XF, y1 = G.YTOP - 2, x2 = G.XW, y2 = plateY(G.XW) + sheetH(P.sed); const f = Math.min(1, Math.max(0, (xx - x1) / (x2 - x1))); return y1 + (y2 - y1) * f; };
  const SLICE = 24, SDIP = 32 * Math.PI / 180;
  function wedgeStrat(px, h) { const q = px - h / Math.tan(SDIP), k = Math.floor(q / SLICE); return ((k + 1) * SLICE - q) * Math.sin(SDIP); }
  function add(px, py, rr, mt, s, state) {
    if (N >= NMAX) return -1;
    const i = N++;
    x[i] = px; y[i] = py; r[i] = rr; mat[i] = mt; alive[i] = 1; st[i] = state; strat[i] = s; vx[i] = vy[i] = 0;
    m[i] = Math.PI * rr * rr; im[i] = 1 / m[i]; mu[i] = mt === DEC && rootX < 1e8 ? Math.min(P.lockMu, 0.6) : muOf(mt); wUt[i] = 0; xr[i] = 1e9; weak[i] = 0; lastBrk[i] = -1e6;
    return i;
  }
  function muOf(mt) { return mt === DEC ? P.muDec : mt === CONT ? P.muCont : P.muInt; }

  // Layers on the plate, from its surface up: chert, weak layer, trench fill.
  function sheetClass(px, py, sed) {
    const u = px - smX(), hs = P.seamount ? smHeight(u) : 0, hp = py - yP(px), h = hp - hs;
    if (P.seamount && Math.abs(u) <= G.CAP.hw + 2 && hp > G.SM.h - 1) {
      const hc = h, hw = G.CAP.hw - 0.22 * hc;
      if (hc > 0 && hc <= G.CAP.h && Math.abs(u) <= hw) return [hc < G.CAP.hb * r0 ? BASALT : LS, hc];
      return null;
    }
    if (hp > sheetH(sed)) return null;
    if (h < 1.9 * r0) return [CHERT, h];
    if (h >= P.decAt * r0 && h < (P.decAt + 1.6) * r0) return [DEC, h];
    return [SED, hp - 1.9 * r0];
  }

  function build() {
    const s = 1.85 * r0, dy = s * Math.sqrt(3) / 2;
    // continent: coarser, strongly bonded blocks
    const sc = s * 1.5, dyc = sc * Math.sqrt(3) / 2;
    let row = 0;
    for (let yy = plateY(G.XL) + 3.5 * r0; yy < G.YTOP - 0.6; yy += dyc, row++) for (let xx = G.XL + 1.4 + ((row & 1) ? sc / 2 : 0); xx < G.XB; xx += sc) {
      const rr = r0 * (1.15 + 0.35 * rng()), jx = xx + (rng() - 0.5) * 0.4 * r0, jy = yy + (rng() - 0.5) * 0.4 * r0;
      if (jx - rr < G.XL || jy - plateY(jx) < 3.6 * r0 + rr * 0.9 || jy + rr > G.YTOP || jx + rr > faceX(jy)) continue;
      add(jx, jy, rr, CONT, jy, 1);
    }
    row = 0;
    for (let yy = plateY(G.XL) - 1; yy < G.YTOP + 8; yy += dy, row++) for (let xx = G.XL - 2 + ((row & 1) ? s / 2 : 0); xx < G.XIN - 0.5; xx += s) {
      const rr = r0 * (0.64 + 0.36 * rng()), jx = xx + (rng() - 0.5) * 0.4 * r0, jy = yy + (rng() - 0.5) * 0.4 * r0;
      if (jy - base(jx) < rr * 0.95) continue;
      const h = jy - yP(jx);
      if (jx < G.XW) {
        if (h < 3.5 * r0) { add(jx, jy, rr, h < 1.9 * r0 ? CHERT : DEC, h, 1); continue; }
        if (jx - rr < faceX(jy) - 0.2 || jy > wedgeTop(jx)) continue;
        const q = wedgeStrat(jx, h - 3.5 * r0);
        add(jx, jy, rr, q < 1.7 * r0 ? CHERT : WEDGE, q, 1);
      } else {
        const c = sheetClass(jx, jy, P.sed); if (!c) continue;
        add(jx, jy, rr, c[0], c[1], 1);
      }
    }
    // the sheet's next column, in the plate's own frame
    colK = 0; nextCol = G.XIN + travel;
    let ms = 0, mn = 1e9; for (let i = 0; i < N; i++) { ms += m[i]; if (m[i] < mn) mn = m[i]; }
    mAvg = Math.PI * 0.82 * 0.82 * r0 * r0;
    dt = P.dtFactor * Math.sqrt(Math.PI * 0.4096 * r0 * r0 / P.kn);
  }

  // New sea floor arrives at the seaward end, one lattice column at a time.
  function feed() {
    const s = 1.85 * r0, dy = s * Math.sqrt(3) / 2;
    while (nextCol - travel < G.XIN + s) {
      const X = nextCol - travel;
      let row = 0;
      for (let h = 0.95 * r0; h < 60; h += dy, row++) {
        const xx = X + ((row & 1) ? s / 2 : 0) + (rng() - 0.5) * 0.3 * r0, yy = base(xx) + h + (rng() - 0.5) * 0.2 * r0;
        const c = sheetClass(xx, yy, P.sed); if (!c) { if (yy - yP(xx) > sheetH(P.sed) + 1) break; continue; }
        const i = add(xx, yy, r0 * (0.64 + 0.36 * rng()), c[0], c[1], 0);
        if (i >= 0) { vx[i] = -P.speed; vy[i] = -P.speed * dP(xx); }
      }
      nextCol += s; need = true;
    }
  }

  // ---- neighbour list ----
  function rebuild() {
    cellHead.fill(-1);
    let i, cx, cy;
    for (i = 0; i < N; i++) {
      if (!alive[i]) continue;
      cx = ((x[i] - gx0) / cs) | 0; cy = ((y[i] - gy0) / cs) | 0;
      if (cx < 0) cx = 0; else if (cx >= gnx) cx = gnx - 1; if (cy < 0) cy = 0; else if (cy >= gny) cy = gny - 1;
      const c = cy * gnx + cx; cellNext[i] = cellHead[c]; cellHead[c] = i;
    }
    let T = obS; obS = nbS; nbS = T; T = obJ; obJ = nbJ; nbJ = T; T = obU; obU = nbU; nbU = T;
    let cnt = 0; const skin = P.skin * r0, last = nLast;
    for (i = 0; i < N; i++) {
      nbS[i] = cnt; if (!alive[i]) continue;
      const xi = x[i], yi = y[i], ri = r[i], big = ri > 1.01 * r0 ? REACH : 1;
      cx = ((xi - gx0) / cs) | 0; cy = ((yi - gy0) / cs) | 0;
      if (cx < 0) cx = 0; else if (cx >= gnx) cx = gnx - 1; if (cy < 0) cy = 0; else if (cy >= gny) cy = gny - 1;
      let nt = 0;
      // coarse continent disks look one cell further; they come first in index order,
      // so every mixed pair is found from the coarse side
      for (let oy = -big; oy <= big; oy++) { const yy = cy + oy; if (yy < 0 || yy >= gny) continue;
        for (let ox = -big; ox <= big; ox++) { const xx = cx + ox; if (xx < 0 || xx >= gnx) continue;
          for (let j = cellHead[yy * gnx + xx]; j !== -1; j = cellNext[j]) if (j > i) {
            const dx = x[j] - xi, dy = y[j] - yi, cut = ri + r[j] + skin;
            if (dx * dx + dy * dy < cut * cut && nt < 256) tmpJ[nt++] = j;
          } } }
      for (let a = 1; a < nt; a++) { const v = tmpJ[a]; let b = a - 1; while (b >= 0 && tmpJ[b] > v) { tmpJ[b + 1] = tmpJ[b]; b--; } tmpJ[b + 1] = v; }
      if (cnt + nt > nbJ.length) { const L = (nbJ.length * 1.5 | 0) + nt; const a = new Int32Array(L); a.set(nbJ); nbJ = a; const b = new Float64Array(L); b.set(nbU); nbU = b; }
      let o = i < last ? obS[i] : 0; const oe = i < last ? obS[i + 1] : 0;
      for (let a = 0; a < nt; a++) { const j = tmpJ[a]; while (o < oe && obJ[o] < j) o++; nbJ[cnt] = j; nbU[cnt] = (o < oe && obJ[o] === j) ? obU[o] : 0; cnt++; }
    }
    nbS[N] = cnt; nLast = N;
    if (obJ.length < nbJ.length) { obJ = new Int32Array(nbJ.length); obU = new Float64Array(nbJ.length); }
    for (i = 0; i < N; i++) { xr[i] = x[i]; yr[i] = y[i]; }
    plateDisp = 0; need = false;
    if (bDead > 800) compact();
  }
  let nLast = 0;

  // ---- bonds ----
  function strength(a, b) {
    if (a === DEC || b === DEC) return 0;
    const la = a === LS || a === BASALT, lb = b === LS || b === BASALT;
    if (la && lb) return P.bLs;
    if (la || lb) return P.bSed;
    if (a === CONT && b === CONT) return P.bCont;
    if (a === CHERT && b === CHERT) return P.bChert;
    return P.bSed;
  }
  function bond(i, j) {
    const s = strength(mat[i], mat[j]); if (!(s > 0)) return;
    const dx = x[j] - x[i], dy = y[j] - y[i], d = Math.sqrt(dx * dx + dy * dy), rs = r[i] + r[j];
    if (d > rs * 1.1) return;
    if (nB >= BC) { compact(); if (nB >= BC) return; }
    bI[nB] = i; bJ[nB] = j; bD[nB] = Math.max(d, rs); bU[nB] = 0; bT[nB] = s * 0.5 * rs; bK[nB] = 1; nB++;
  }
  function compact() {
    let k = 0;
    for (let b = 0; b < nB; b++) if (bK[b]) { if (k !== b) { bI[k] = bI[b]; bJ[k] = bJ[b]; bD[k] = bD[b]; bU[k] = bU[b]; bT[k] = bT[b]; bK[k] = 1; } k++; }
    nB = k; bDead = 0;
  }
  // Freshly settled sea floor hardens (gets bonds) a little way in from the end.
  function harden() {
    const xb = G.XIN - 34; let any = false;
    for (let i = 0; i < N; i++) if (alive[i] && st[i] === 0 && x[i] < xb) { st[i] = 2; any = true; }
    if (!any) return;
    for (let i = 0; i < N; i++) { const si = st[i]; if (!alive[i] || !si) continue;
      for (let k = nbS[i]; k < nbS[i + 1]; k++) { const j = nbJ[k], sj = st[j]; if (sj && (si === 2 || sj === 2)) bond(i, j); } }
    for (let i = 0; i < N; i++) if (st[i] === 2) st[i] = 1;
  }

  function kill(i) { alive[i] = 0; x[i] = -1e4; y[i] = -1e4; vx[i] = vy[i] = 0; need = true; }

  // ---- one time step ----
  function stepOnce(moving, gd) {
    if (need) { rebuild(); if (moving) harden(); }
    const v = moving ? P.speed : 0, d = dt, kn = P.kn, kt = kn * 0.5, cn = 2 * P.zeta * Math.sqrt(mAvg * kn), ct = cn * 0.5, g = P.g;
    let i, k;
    travel += v * d; plateDisp += v * d;
    if (smHalt && moving) { smRate = Math.min(v, smRate + v * v * d / 25); smStop += smRate * d; }
    for (i = 0; i < N; i++) { fx[i] = 0; fy[i] = -m[i] * g; }
    // contacts between particles
    for (i = 0; i < N; i++) {
      const s0 = nbS[i], s1 = nbS[i + 1]; if (s0 === s1) continue;
      const xi = x[i], yi = y[i], ri = r[i], vxi = vx[i], vyi = vy[i], mi = mu[i]; let ax = 0, ay = 0;
      for (k = s0; k < s1; k++) {
        const j = nbJ[k], dx = x[j] - xi, dy = y[j] - yi, rs = ri + r[j], d2 = dx * dx + dy * dy;
        if (d2 >= rs * rs) { nbU[k] = 0; continue; }
        const ds = Math.sqrt(d2) + 1e-12, nx = dx / ds, ny = dy / ds, dvx = vx[j] - vxi, dvy = vy[j] - vyi, vn = dvx * nx + dvy * ny, vt = -dvx * ny + dvy * nx;
        let Fn = kn * (rs - ds) - cn * vn; if (Fn < 0) Fn = 0;
        let ut = nbU[k] + vt * d, Ft = -kt * ut - ct * vt; const mj = mu[j], lim = (mi < mj ? mi : mj) * Fn;
        if (Ft > lim) { Ft = lim; ut = -lim / kt; } else if (Ft < -lim) { Ft = -lim; ut = lim / kt; }
        nbU[k] = ut;
        const Fx = Fn * nx - Ft * ny, Fy = Fn * ny + Ft * nx;
        fx[j] += Fx; fy[j] += Fy; ax -= Fx; ay -= Fy;
      }
      fx[i] += ax; fy[i] += ay;
    }
    // bonds: tension and shear springs that snap
    const ks = kn * 0.5;
    for (let b = 0; b < nB; b++) {
      if (!bK[b]) continue; i = bI[b]; const j = bJ[b];
      if (!alive[i] || !alive[j]) { bK[b] = 0; bDead++; continue; }
      const dx = x[j] - x[i], dy = y[j] - y[i], ds = Math.sqrt(dx * dx + dy * dy) + 1e-12, e = ds - bD[b], nx = dx / ds, ny = dy / ds;
      const dvx = vx[j] - vx[i], dvy = vy[j] - vy[i], vn = dvx * nx + dvy * ny, vt = -dvx * ny + dvy * nx;
      const us = bU[b] + vt * d; let Fs = -ks * us, Fb = e > 0 ? -kn * e : 0; const T = bT[b];
      if (-Fb > T || Fs > T || -Fs > T) { bK[b] = 0; bDead++; lastBrk[i] = lastBrk[j] = travel; continue; }
      bU[b] = us; if (e > 0) Fb -= cn * vn; Fs -= ct * vt;
      const Fx = Fb * nx - Fs * ny, Fy = Fb * ny + Fs * nx;
      fx[j] += Fx; fy[j] += Fy; fx[i] -= Fx; fy[i] -= Fy;
    }
    // the plate and the volcano riding on it: one moving surface
    const sx = smX(), sm = P.seamount ? 1 : 0, aS = G.SM.a, vS = v - smRate;
    for (i = 0; i < N; i++) {
      if (!alive[i]) continue; const xi = x[i], u = xi - sx, on = sm && u > -aS && u < aS;
      const yb = yP(xi) + (on ? smHeight(u) : 0), hh = y[i] - yb; if (hh > 2.2 * r[i]) { wUt[i] = 0; continue; }
      const sl = dP(xi) + (on ? smSlope(u) : 0), co = 1 / Math.sqrt(1 + sl * sl), gap = hh * co - r[i];
      if (gap >= 0) { wUt[i] = 0; continue; }
      const nx = -sl * co, ny = co, w = on && smHeight(u) > 0.6 ? vS : v, rvx = vx[i] + w, rvy = vy[i] + w * dP(xi), vn = rvx * nx + rvy * ny, vt = -rvx * ny + rvy * nx;
      let Fn = -kn * gap - cn * vn; if (Fn < 0) Fn = 0;
      const lim = (on && smHeight(u) > 0.6 ? P.muSm : xi > rootX ? muPl : P.muPlate) * Fn; let ut = wUt[i] + vt * d, Ft = -kt * ut - ct * vt;
      if (Ft > lim) { Ft = lim; ut = -lim / kt; } else if (Ft < -lim) { Ft = -lim; ut = lim / kt; }
      wUt[i] = ut; fx[i] += Fn * nx - Ft * ny; fy[i] += Fn * ny + Ft * nx;
    }
    // glue between the cap and the volcano
    if (cap && cap.on && moving) {
      let left = 0;
      for (k = 0; k < cap.n; k++) {
        if (!cap.K[k]) continue; i = cap.A[k]; if (!alive[i]) { cap.K[k] = 0; continue; }
        const ax = cap.U[k] + sx, ay = yP(ax) + cap.H[k], ex = x[i] - ax, ey = y[i] - ay, L = Math.sqrt(ex * ex + ey * ey), T = P.bCap * r[i];
        if (kn * L > T) { cap.K[k] = 0; lastBrk[i] = travel; continue; }
        fx[i] -= kn * ex + cn * (vx[i] + vS); fy[i] -= kn * ey + cn * (vy[i] + vS * dP(x[i])); left++;
      }
      cap.left = left; if (!left) { cap.on = false; ev.cut = travel; }
      else if (ev.cut === null && left < 0.5 * cap.n) ev.cut = travel;
    }
    // landward end: a rough wall above the channel the plate goes down through
    const wb = base(G.XL) + P.exit * r0;
    for (i = 0; i < N; i++) {
      if (!alive[i] || x[i] - r[i] > G.XL || y[i] < wb) continue;
      const vn = vx[i]; let Fn = kn * (G.XL - x[i] + r[i]) - cn * vn; if (Fn < 0) Fn = 0; if (Fn > 400) Fn = 400;
      const lim = P.muWall * Fn; let Ft = -ct * 4 * vy[i]; if (Ft > lim) Ft = lim; else if (Ft < -lim) Ft = -lim;
      fx[i] += Fn; fy[i] += Ft;
    }
    if (body) rigid(d);
    // integrate
    const damp = 1 - gd * d, vm2 = 900, xf = G.XIN - 6, xs = G.XIN - 30, ds2 = 1 - 1.5 * d; let md = 0;
    const YE = G.YTOP + P.erode;
    for (i = 0; i < N; i++) {
      if (!alive[i] || (body && body.has[i])) continue;
      let nvx, nvy; const xi = x[i];
      if (moving && xi > xf) { nvx = -v; nvy = -v * dP(xi); }        // end of the sheet: carried by the plate
      else {
        nvx = vx[i] + fx[i] * im[i] * d; nvy = vy[i] + fy[i] * im[i] * d;
        if (moving && xi > xs && st[i] === 0) { nvx = -v + (nvx + v) * ds2; nvy *= ds2; } else { nvx *= damp; nvy *= damp; }
        const s2 = nvx * nvx + nvy * nvy; if (s2 > vm2) { const q = 30 / Math.sqrt(s2); nvx *= q; nvy *= q; }
      }
      vx[i] = nvx; vy[i] = nvy; const X = xi + nvx * d, Y = y[i] + nvy * d; x[i] = X; y[i] = Y;
      if (X < G.XL - 5 || Y < -95) { kill(i); continue; }
      if (Y > YE && moving && mat[i] !== LS) { kill(i); continue; }    // waves and rain plane off what rises above the land
      const ex = X - xr[i], ey = Y - yr[i], e2 = ex * ex + ey * ey; if (e2 > md) md = e2;
    }
    const hs = 0.5 * P.skin * r0; if (md > hs * hs) need = true;
    t += d; steps++;
  }
    let smRate = 0, smHalt = 0, lastRain = 0;

  // ---- the cap ----
  function makeCap() {
    if (!P.seamount) return;
    const ids = [], A = [], U = [], H = [], sx = smX();
    for (let i = 0; i < N; i++) if (mat[i] === LS || mat[i] === BASALT) ids.push(i);
    for (const i of ids) { const h = y[i] - yP(x[i]); if (h - GEO.SM.h < 1.35 * r0) { A.push(i); U.push(x[i] - sx); H.push(h); } }
    cap = { ids: Int32Array.from(ids), A, U, H, K: new Uint8Array(A.length).fill(1), n: A.length, left: A.length, on: true, N: ids.length };
    const c = capState(); cap.turn0 = c.turn; cap.x0 = c.x; cap.y0 = c.y; cap.minY = c.y;
  }
  function capState() {
    let n = 0, sx = 0, sy = 0, tx = 0, ty = 0, tn = 0, bx = 0, by = 0, bn = 0, mx = -1e9, mn = 1e9, top = -1e9, lo = 1e9; const mid = G.CAP.h * 0.55;
    if (cap) for (const i of cap.ids) { if (!alive[i]) continue; n++; sx += x[i]; sy += y[i]; if (x[i] > mx) mx = x[i]; if (x[i] < mn) mn = x[i]; if (y[i] > top) top = y[i]; if (y[i] < lo) lo = y[i];
      if (strat[i] > mid) { tx += x[i]; ty += y[i]; tn++; } else { bx += x[i]; by += y[i]; bn++; } }
    if (!n) return { n: 0, frac: 0, x: null, y: null };
    const dx = tx / tn - bx / bn, dy = ty / tn - by / bn;
    // turn, clockwise from upright (deg): 0 upright, 180 upside down
    return { n, frac: n / cap.N, x: sx / n, y: sy / n, xmax: mx, xmin: mn, top, lo, turn: tn && bn ? Math.atan2(dx, dy) * 180 / Math.PI - (cap.turn0 || 0) : 0 };
  }

  // Guided: pre-weaken a landward-dipping band just beneath the limestone.
  function makeSplay(c) {
    ev.splay = travel;
    const a = P.splayDip * Math.PI / 180, ta = Math.tan(a), ca = Math.cos(a), qx = c.xmax, qy = c.lo - P.splayBelow, w = P.splayWidth * r0;
    let n = 0;
    for (let i = 0; i < N; i++) {
      if (!alive[i] || mat[i] === LS || mat[i] === BASALT || mat[i] === CONT) continue;
      if (Math.abs(y[i] - (qy + (x[i] - qx) * ta)) * ca > w || y[i] < yP(x[i]) + 2 * r0 || x[i] > qx + 90) continue;
      weak[i] = 1; mu[i] = P.splayMu; lastBrk[i] = travel + 12; n++;
    }
    for (let b = 0; b < nB; b++) if (bK[b] && (weak[bI[b]] || weak[bJ[b]])) { bK[b] = 0; bDead++; }
    // the plate-boundary fault seaward of the splay's root locks: from now on
    // the plate's push is taken up on the splay (out-of-sequence thrusting)
    rootX = c.xmin; muPl = P.lockMu;
    for (let i = 0; i < N; i++) if (alive[i] && mat[i] === DEC && !weak[i] && x[i] > rootX) mu[i] = Math.min(P.lockMu, 0.6);
    // a few grains along the band, so the fault can be found again as it bends
    const band = []; for (let i = 0; i < N; i++) if (weak[i] === 1) band.push(i);
    band.sort((p, q) => x[p] - x[q]);
    const ids = []; for (let k = 0; k < 9 && band.length; k++) ids.push(band[Math.round((band.length - 1) * (0.03 + 0.94 * k / 8))]);
    // rock around and under the limestone is crushed (loses its bonds, slides more
    // easily), so it can flow into the space the block leaves
    const crushed = (i) => x[i] > c.xmin - P.crush && x[i] < c.xmax + 10 && y[i] < c.y + 0.6 * P.crush && mat[i] !== LS && mat[i] !== BASALT && mat[i] !== CONT;
    for (let b = 0; b < nB; b++) if (bK[b] && (crushed(bI[b]) || crushed(bJ[b]))) { bK[b] = 0; bDead++; }
    for (let i = 0; i < N; i++) if (alive[i] && !weak[i] && crushed(i)) { weak[i] = 2; mu[i] = P.crushMu; }
    splayLine = { x: qx, y: qy, n, ids };
    startBody();
  }

  // Guided: once the splay exists the cap is moved as one rigid block. Its speed
  // up the fault and its turning are prescribed; the rock around it is not, and
  // its push and drag act back on the block's path.
  function startBody() {
    const ids = [], ox = [], oy = []; let M = 0, cx = 0, cy = 0, ux = 0, uy = 0; const has = new Uint8Array(NMAX);
    for (const i of cap.ids) { if (!alive[i]) continue; ids.push(i); M += m[i]; cx += m[i] * x[i]; cy += m[i] * y[i]; ux += m[i] * vx[i]; uy += m[i] * vy[i]; has[i] = 1; }
    cx /= M; cy /= M; for (const i of ids) { ox.push(x[i] - cx); oy.push(y[i] - cy); }
    for (let b = 0; b < nB; b++) if (bK[b] && has[bI[b]] !== has[bJ[b]]) { bK[b] = 0; bDead++; }
    body = { ids, ox, oy, has, M, cx, cy, ux: ux / M, uy: uy / M, th: 0, go: 1 };
  }
  function rigid(d) {
    const B = body, v = P.speed, a = P.splayDip * Math.PI / 180, ramp = Math.min(1, (travel - ev.splay) / 60) * B.go; let Fx = 0, Fy = 0;
    for (const i of B.ids) { Fx += fx[i]; Fy += fy[i]; }
    const tx = Math.cos(a) * P.rise * v * ramp, ty = Math.sin(a) * P.rise * v * ramp, K = 40;
    B.ux += (Fx / B.M + K * (tx - B.ux)) * d; B.uy += (Fy / B.M + K * (ty - B.uy)) * d;
    const q = Math.hypot(B.ux, B.uy); if (q > 4) { B.ux *= 4 / q; B.uy *= 4 / q; }
    B.cx += B.ux * d; B.cy += B.uy * d;
    let om = 0;
    if (P.roll && ev.rollEnd === null && travel > ev.splay + P.rollDelay) {
      if (ev.rollStart === null) ev.rollStart = travel;
      const f = Math.min(1, (travel - ev.rollStart) / P.rollLen), D = -P.rollDeg * Math.PI / 180;
      B.th = D * f * f * (3 - 2 * f); om = D * 6 * f * (1 - f) / P.rollLen * v;
      if (f >= 1) ev.rollEnd = travel;
    }
    const co = Math.cos(B.th), si = Math.sin(B.th); let md = 0;
    for (let k = 0; k < B.ids.length; k++) {
      const i = B.ids[k], p = co * B.ox[k] - si * B.oy[k], h = si * B.ox[k] + co * B.oy[k];
      x[i] = B.cx + p; y[i] = B.cy + h; vx[i] = B.ux - om * h; vy[i] = B.uy + om * p;
      const ex = x[i] - xr[i], ey = y[i] - yr[i], e2 = ex * ex + ey * ey; if (e2 > md) md = e2;
    }
    const hs = 0.5 * P.skin * r0; if (md > hs * hs) need = true;
  }
  // The block has arrived: hand it back to the free physics.
  function release() {
    ev.arrive = travel;
    for (let b = 0; b < nB; b++) if (bK[b] && body.has[bI[b]] && body.has[bJ[b]]) bU[b] = 0;
    // the crushed zone hardens again and holds the block
    for (let i = 0; i < N; i++) if (weak[i]) { weak[i] += 2; mu[i] = P.muInt; }
    for (let i = 0; i < N; i++) if (alive[i]) for (let k = nbS[i]; k < nbS[i + 1]; k++) { const j = nbJ[k]; if (alive[j] && !(body.has[i] && body.has[j]) && (weak[i] || weak[j] || body.has[i] || body.has[j])) bond(i, j); }
    body = null;
  }

  // Hollows on the landward side of the outer ridge catch mud and sand from the
  // land (forearc basin). Loose grains are laid on the floor until it is level.
  const NB = 80, surf = new Float64Array(NB), bw = 2.5, sx0 = -10;
  function rain() {
    surf.fill(-1e9);
    for (let i = 0; i < N; i++) { if (!alive[i]) continue; const k = Math.floor((x[i] - sx0) / bw); if (k >= 0 && k < NB && y[i] + r[i] > surf[k]) surf[k] = y[i] + r[i]; }
    let ridge = -1e9;
    for (let k = NB - 2; k > 0; k--) {
      const s = surf[k], lv = Math.min(ridge - 2, G.YSEA - 5), X = sx0 + (k + 0.5) * bw;
      // only the lowest spots catch a grain, so the fill stays level
      if (s < lv && s > -1e8 && X > G.XF - 6 && s <= surf[k - 1] + 0.8 && s <= surf[k + 1] + 0.8) { const j = add(X + (rng() - 0.5) * 1.2, s + 0.9 * r0, r0 * (0.64 + 0.36 * rng()), BASIN, s, 3); if (j >= 0) need = true; }
      if (s > ridge) ridge = s;
    }
  }

  function events() {
    if (P.basin && ev.splay !== null && travel - lastRain > 3) { lastRain = travel; rain(); }
    if (P.stopAt && !smHalt && smX() < P.stopAt) { smHalt = 1; ev.stop = travel; }
    if (!cap) return;
    const c = capState(); if (!c.n) { if (ev.gone === null) ev.gone = travel; return; }
    if (c.y < cap.minY) cap.minY = c.y;
    if (P.splay && ev.splay === null && !cap.on && c.x - smX() > P.splayLag && c.x < P.splayX && c.x > 30 && c.frac > 0.6) makeSplay(c);
    if (body && c.y + (c.top - c.y) > G.YSEA - P.arrive) { if (!P.roll || ev.rollEnd !== null) release(); else body.go = 0; }
  }

  // ---- public ----
  build();
  for (let q = 0; q < 24; q++) for (let k = 0; k < 100; k++) stepOnce(false, 1.5);
  rebuild();
  for (let i = 0; i < N; i++) for (let k = nbS[i]; k < nbS[i + 1]; k++) bond(i, nbJ[k]);
  makeCap();
  t = 0; travel = 0; steps = 0; need = true;
  for (let i = 0; i < N; i++) if (x[i] > G.XW - 5) { vx[i] = -P.speed; vy[i] = -P.speed * dP(x[i]); } else { vx[i] = vy[i] = 0; }

  function step(n) { for (let k = 0; k < n; k++) { stepOnce(true, P.gDamp); if (steps % 20 === 0) feed(); if (steps % 100 === 0) events(); } }
  function stats() {
    let n = 0; for (let i = 0; i < N; i++) n += alive[i];
    const c = capState();
    let over = null; if (c.n) { let ty = -1e9; for (let i = 0; i < N; i++) if (alive[i] && Math.abs(x[i] - c.x) < 6 && y[i] > ty) ty = y[i]; over = ty - c.top; }
    return { travel, steps, particles: n, total: N, bonds: nB - bDead, cap: c, capJoined: cap ? cap.left / cap.n : 0, capRise: c.n ? c.y - cap.minY : 0, cover: over, smX: smX(), ev: { ...ev }, splay: splayLine, guided: !!body };
  }
  return {
    P, step, stats, capState, get N() { return N; }, get travel() { return travel; }, get dt() { return dt; }, get ev() { return ev; },
    x, y, vx, vy, r, mat, strat, alive, lastBrk, weak, smX,
    set(p) { Object.assign(P, p); for (let i = 0; i < N; i++) mu[i] = weak[i] === 1 ? P.splayMu : weak[i] === 2 ? P.crushMu : muOf(mat[i]); },
  };
}
