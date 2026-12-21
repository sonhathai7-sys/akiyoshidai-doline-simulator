// The picture of chapter 3: sea and sky as in chapters 1-2, the bending plate
// and the volcano as smooth shapes, the grains as continuous rock (rocks.js),
// and the marks that explain them. Both axes have the same scale here.

import { GEO, plateY, plateSlope, smHeight } from './physics.js';
import { Q, DEAD, SURF_N, SURF_X0, SURF_DX } from './track.js';
import { createRocks } from './rocks.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, f) => a + (b - a) * f;
const PLATE = 62;                 // drawn thickness of the plate, units
const DISK = ['#dcbd8e', '#e8902f', '#b98f5f', '#a67c4e', '#3f8f4a', '#bcd8f2', '#6b5140', '#b7b48c'];

let rocks;                        // undefined until first use, null without WebGL2

/** Everything about one moment that drawing and labels need. */
export function moment(track, T) {
  const k = track && track.at(T); if (!k) return null;
  const { a, b, f } = k, A = a.meta, B = b.meta, m = { a, b, f, ev: A.ev, T, guided: A.guided, join: A.join };
  m.smX = mix(A.smX, B.smX, f);
  m.surf = A.surf.map((v, i) => (v === null || B.surf[i] === null ? (v ?? B.surf[i]) : mix(v, B.surf[i], f)));
  if (A.cap) {
    const C = B.cap || A.cap, c = m.cap = {};
    for (const q of ['frac', 'x', 'y', 'x0', 'x1', 'top', 'lo', 'cover']) c[q] = mix(A.cap[q], C[q], f);
    let d = C.turn - A.cap.turn; if (d > 180) d -= 360; if (d < -180) d += 360;
    c.turn = (((A.cap.turn + d * f) % 360) + 360) % 360;
  }
  const ids = A.splay || B.splay;
  if (ids) m.splay = ids.map((i) => { const p = a.pos, q = b.pos; if (2 * i + 1 >= p.length || p[2 * i] === DEAD || q[2 * i] === DEAD) return null; return [mix(p[2 * i], q[2 * i], f) / Q, mix(p[2 * i + 1], q[2 * i + 1], f) / Q]; }).filter(Boolean);
  return m;
}

/** Trench: the lowest point of the smoothed sea floor in front of the wedge. */
function trenchOf(m) {
  let best = null;
  for (let i = 2; i < SURF_N - 2; i++) {
    const x = SURF_X0 + (i + 0.5) * SURF_DX; if (x < 135 || x > 260 || (m.smX > -900 && Math.abs(x - m.smX) < 40)) continue;
    let s = 0, n = 0; for (let k = -2; k <= 2; k++) if (m.surf[i + k] !== null) { s += m.surf[i + k]; n++; }
    if (n && (!best || s / n < best.y - 0.05)) best = { x, y: s / n };
  }
  return best;
}

export function surfAt(m, x) {
  const q = (x - SURF_X0) / SURF_DX - 0.5, i = clamp(Math.floor(q), 0, SURF_N - 2), a = m.surf[i], b = m.surf[i + 1];
  return a === null ? (b ?? 0) : b === null ? a : mix(a, b, clamp(q - i, 0, 1));
}

/**
 * o: {track, T, seamount, time, reduced, fault (0..1), marks: {...}, labels: {...}, trail, message}
 */
export function drawCollision(ctx, kit, V, dpr, o) {
  const { W, H } = V, s = 1 / V.kmPerPx, x0 = -(V.wc + (W / 2) * V.kmPerPx), seaY = V.seaY;
  const X = (x) => (x - x0) * s, Y = (y) => seaY + (GEO.YSEA - y) * s, wx = (px) => x0 + px / s;
  const S = { time: o.time, reduced: o.reduced, warm: 0.45 };
  const VV = { ...V, A: (29.5 * s) / 5500 };
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  kit.sky(VV, S); kit.water(VV, S); kit.shafts(VV, S);
  const m = moment(o.track, o.T), sm = o.seamount && m ? m.smX : -999;
  const pts = []; for (let px = -8; px <= W + 8; px += 4) { const x = wx(px); pts.push([px, Y(plateY(x)), x]); }

  // hot mantle below the plate
  const yB = Math.max(...pts.map((p) => p[1]));
  const g0 = ctx.createLinearGradient(0, Y(-20), 0, Math.max(H, Y(-120)));
  g0.addColorStop(0, '#7a3a22'); g0.addColorStop(0.5, '#4a1f13'); g0.addColorStop(1, '#2a100a');
  ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py + 2) : ctx.moveTo(px, py + 2))); ctx.lineTo(W + 8, H); ctx.lineTo(-8, H); ctx.closePath();
  ctx.fillStyle = g0; ctx.fill();
  // plate
  ctx.save();
  ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1] + PLATE * s);
  ctx.closePath();
  const g1 = ctx.createLinearGradient(0, Y(0), 0, Y(0) + PLATE * s * 1.5);
  g1.addColorStop(0, '#c2b4e0'); g1.addColorStop(0.3, '#a99ac8'); g1.addColorStop(0.75, '#8a77b4'); g1.addColorStop(1, '#6e5a98');
  ctx.fillStyle = g1; ctx.fill(); ctx.clip();
  kit.tile(ctx, kit.tex.plate, -20, Y(0) - 10, W + 20, H + 20, -o.T * s, 0, 0.3);
  ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1] + 6 * s);
  ctx.closePath(); ctx.fillStyle = 'rgba(70,58,120,.28)'; ctx.fill();
  ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py + (PLATE - 5) * s) : ctx.moveTo(px, py + (PLATE - 5) * s)));
  for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1] + PLATE * s + 2);
  ctx.closePath(); ctx.fillStyle = 'rgba(170,90,110,.35)'; ctx.fill();
  // chevrons ride the plate and show its motion
  ctx.strokeStyle = 'rgba(245,240,255,.42)'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let k = -3, sp = 46; k < 14; k++) { const x = k * sp + sp - (o.T % sp), t = Math.atan(plateSlope(x)), cx = X(x), cy = Y(plateY(x)) + 17 * s, q = clamp(1.5 * s, 5, 9);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-t); ctx.beginPath(); ctx.moveTo(q * 0.6, -q); ctx.lineTo(-q * 0.4, 0); ctx.lineTo(q * 0.6, q); ctx.stroke(); ctx.restore(); }
  ctx.restore();
  ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.strokeStyle = 'rgba(225,215,245,.55)'; ctx.lineWidth = 1; ctx.stroke();

  if (!m) { kit.surface(VV, S); kit.bottomFade(V); if (o.message) note(ctx, W, V, o.message); return null; }

  // volcano, a rigid passenger of the plate
  const a = GEO.SM.a;
  if (o.seamount && X(sm + a) > -5 && X(sm - a) < W + 5) {
    ctx.save(); ctx.beginPath();
    for (let u = -a; u <= a; u += 2) { const x = sm + u, px = X(x), py = Y(plateY(x) + smHeight(u)); u === -a ? ctx.moveTo(px, py) : ctx.lineTo(px, py); }
    for (let u = a; u >= -a; u -= 4) ctx.lineTo(X(sm + u), Y(plateY(sm + u)) + 0.5);
    ctx.closePath();
    const yt = Y(plateY(sm) + GEO.SM.h), g = ctx.createLinearGradient(0, yt, 0, yt + 24 * s);
    g.addColorStop(0, '#5aa865'); g.addColorStop(0.5, '#3f8f4a'); g.addColorStop(1, '#2b6a35'); ctx.fillStyle = g; ctx.fill();
    ctx.clip(); kit.tile(ctx, kit.tex.basalt, X(sm - a), yt - 10, X(sm + a), yt + 60 * s, X(sm), Y(plateY(sm)), 0.9); ctx.restore();
  }
  // shadowed rock behind the grains, so gaps between blocks read as cracks, not sea
  ctx.beginPath(); let on = false;
  for (let i = 0; i < SURF_N; i++) { const v = m.surf[i]; if (v === null) continue; const x = SURF_X0 + (i + 0.5) * SURF_DX, lo = plateY(x) + (o.seamount ? smHeight(x - sm) : 0), px = X(x), py = Y(Math.max(lo, v - 2.2)); on ? ctx.lineTo(px, py) : ctx.moveTo(px, py); on = true; }
  for (let i = SURF_N - 1; i >= 0; i--) { const x = SURF_X0 + (i + 0.5) * SURF_DX; ctx.lineTo(X(x), Y(plateY(x) + (o.seamount ? smHeight(x - sm) : 0))); }
  ctx.closePath(); ctx.fillStyle = '#7a5a3e'; ctx.fill();

  if (rocks === undefined) rocks = createRocks();
  const top = Math.max(0, Math.floor(Y(GEO.YTOP + 12))), Hr = H - top;
  if (rocks && rocks.draw(o.track, m.a, m.b, m.f, { s, x0, y0: GEO.YSEA - (top - seaY) / s }, W, Hr, dpr * (o.quality || 1), o.fault, sm)) ctx.drawImage(rocks.canvas, 0, top, W, Hr);
  else disks(ctx, o.track, m, X, Y, s, W);
  kit.surface(VV, S);

  marks(ctx, kit, V, o, m, { X, Y, s, sm });
  kit.bottomFade(V);
  labels(ctx, kit, V, o, m, { X, Y, s, sm });
  if (o.message) note(ctx, W, V, o.message);
  return m;
}

function disks(ctx, track, m, X, Y, s, W) {
  const by = DISK.map(() => new Path2D()), A = m.a.pos, B = m.b.pos, n = A.length / 2;
  for (let i = 0; i < n; i++) {
    if (A[2 * i] === DEAD) continue; const d = B[2 * i] === DEAD, x = X(mix(A[2 * i], d ? A[2 * i] : B[2 * i], m.f) / Q); if (x < -9 || x > W + 9) continue;
    const y = Y(mix(A[2 * i + 1], d ? A[2 * i + 1] : B[2 * i + 1], m.f) / Q), r = (track.rad[i] / 64) * s * 1.12, p = by[track.mat[i]]; p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU);
  }
  by.forEach((p, i) => { ctx.fillStyle = DISK[i]; ctx.fill(p); });
}

// ---------- marks drawn over the rock ----------
function marks(ctx, kit, V, o, m, { X, Y, s, sm }) {
  const M = o.marks || {}, c = m.cap;
  // the way the limestone has come since it was cut loose
  if (o.trail && c && m.ev.cut !== undefined) {
    ctx.beginPath(); let on = false;
    for (const f of o.track.frames) { if (f.T > m.T) break; if (f.T < m.ev.cut || !f.meta.cap) continue; on ? ctx.lineTo(X(f.meta.cap.x), Y(f.meta.cap.y)) : ctx.moveTo(X(f.meta.cap.x), Y(f.meta.cap.y)); on = true; }
    if (on) { ctx.lineTo(X(c.x), Y(c.y)); ctx.setLineDash([2, 6]); ctx.lineCap = 'round'; ctx.lineWidth = 4.4; ctx.strokeStyle = 'rgba(10,24,44,.6)'; ctx.stroke(); ctx.lineWidth = 2.6; ctx.strokeStyle = 'rgba(214,236,255,.95)'; ctx.stroke(); ctx.setLineDash([]); }
  }
  // the giant splay fault
  if (M.splay && m.splay && m.splay.length > 3) {
    const p = m.splay.filter((q) => !c || q[0] > c.x1 + 3).sort((q, r) => q[0] - r[0]); if (c) p.unshift([c.x - 6, c.lo - 1.5], [c.x + 8, c.lo - 1]);
    const L = p.map((q, i) => { const w = p.slice(Math.max(0, i - 1), i + 2); return [w.reduce((t, r) => t + r[0], 0) / w.length, w.reduce((t, r) => t + r[1], 0) / w.length]; });
    ctx.save(); ctx.globalAlpha = M.splay; ctx.beginPath(); L.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))));
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(40,10,4,.55)'; ctx.stroke(); ctx.lineWidth = 2.6; ctx.strokeStyle = '#ff7d4d'; ctx.stroke(); ctx.restore();
    o._splayAt = L[Math.max(0, L.length - 3)];
  }
  // half arrows on the two sides of the plate boundary
  if (M.push) { const x = M.push, y = plateY(x) - 9, t = Math.atan(plateSlope(x)), d = 26; kit.arrow(X(x), Y(y), X(x - d * Math.cos(t)), Y(y - d * Math.sin(t)), 'rgba(255,255,255,.8)', 3); }
  if (M.sink && o.seamount) { const x = sm, y = plateY(x) + 7, d = 24; if (X(x) > 10) kit.arrow(X(x), Y(y), X(x - d), Y(y - d * 0.29), 'rgba(222,255,226,.9)', 3); }
  if (M.rise && c) { const d = 24, y = c.y - 1, x = c.x + 21; kit.arrow(X(x), Y(y), X(x + d * 0.8), Y(y + d * 0.55), '#fff3c4', 3.2); }
  // which way was up when the limestone formed
  if (M.up && c && c.frac > 0.6) {
    const t = (c.turn * Math.PI) / 180, ux = Math.sin(t), uy = Math.cos(t), l0 = 3.6, l1 = 15;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 4; kit.arrow(X(c.x - ux * l0), Y(c.y - uy * l0), X(c.x + ux * l1), Y(c.y + uy * l1), '#ff9fb2', 3.4); ctx.restore();
    o._upAt = [c.x + ux * l1, c.y + uy * l1];
  }
}

function labels(ctx, kit, V, o, m, { X, Y, s, sm }) {
  const L = o.labels || {}, out = [], c = m.cap, tr = trenchOf(m), inX = (px) => px > V.safe.l && px < V.safe.r;
  const add = (text, x, y, dx, dy, pri, more) => { const ax = X(x), ay = Y(y); if (text && inX(ax)) out.push({ text, ax, ay, dx, dy, pri, ...more }); };
  if (c && c.frac > 0.3) {
    if (L.reef) add(L.reef, c.x0 + 3, c.top - 1.5, -1.7, 0.45, 9);
    if (L.limestone) add(L.limestone, c.x - (c.x1 - c.x0) * 0.22, c.y, -1.7, -0.6, 9);
  }
  if (L.up && o._upAt) add(L.up, o._upAt[0], o._upAt[1], 0.9, m.cap.turn > 90 ? 0.9 : -0.8, 8, { dist: 26, color: '#ffd3dc' });
  if (L.seamount && o.seamount && X(sm + GEO.SM.a - 14) > V.safe.l + 40) { const left = X(sm + (L.seamountDx || 26)) < V.safe.l + 40, x = left ? sm + GEO.SM.a - 16 : sm + (L.seamountDx || 26); add(L.seamount, x, plateY(x) + smHeight(x - sm) * 0.5, 0.9, 0.9, 7); }
  if (tr && L.trench) add(L.trench, tr.x, tr.y, 0.3, -1.5, 8);
  if (tr && L.fill) { const x = L.fillX || tr.x + 34; add(L.fill, x, surfAt(m, x) - 5, 0.5, -1.5, 6); }
  if (L.chert) { const x = L.chertX || (tr ? tr.x : 200) + 58; add(L.chert, x, plateY(x) + 1, 0.3, 1.2, 5); }
  if (L.accretion) { const x = L.accX || 108; add(L.accretion, x, mix(plateY(x), surfAt(m, x), 0.62), -0.2, -0.1, 6, { noLeader: true, dist: 1 }); }
  if (L.continent) add(L.continent, 8, GEO.YTOP - 13, 0, 0, 6, { noLeader: true, dist: 1 });
  if (L.plate) { const x = L.plateX || 240; add(L.plate, x, plateY(x) - 24, 0, 0, 5, { noLeader: true, bg: 'rgba(40,30,70,.55)' }); }
  if (L.decollement) { const x = L.decX ? L.decX(m) : 110, y = plateY(x) + (o.seamount ? smHeight(x - sm) : 0) + 2.4; add(L.decollement, x, y, 1.1, 1.3, 8, { color: '#fff3d2' }); }
  if (L.splay && o._splayAt) add(L.splay, o._splayAt[0], o._splayAt[1], 0.9, -1.2, 9, { color: '#ffc9b2', dist: 44 });
  if (o.scale) { ctx.save(); ctx.font = '12px system-ui,-apple-system,"Hiragino Sans","Noto Sans CJK JP",sans-serif'; ctx.fillStyle = 'rgba(243,236,220,.8)'; ctx.shadowColor = 'rgba(0,0,0,.9)'; ctx.shadowBlur = 6; ctx.textBaseline = 'bottom'; ctx.fillText(o.scale, V.safe.l + 4, V.safe.b - 10); ctx.restore(); }
  kit.drawLabels(V, out, []);
}

function note(ctx, W, V, text) {
  ctx.save(); ctx.font = '600 15px system-ui,-apple-system,"Hiragino Sans","Noto Sans CJK JP",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 32, y = mix(V.seaY, V.zoneB, 0.5); ctx.fillStyle = 'rgba(9,11,14,.72)'; ctx.beginPath(); ctx.rect(W / 2 - w / 2, y - 19, w, 38); ctx.fill();
  ctx.fillStyle = '#f3ecdc'; ctx.fillText(text, W / 2, y); ctx.restore();
}
