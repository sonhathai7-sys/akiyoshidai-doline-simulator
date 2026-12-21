// Canvas2D renderer of the cross-section (chapters 1 and 2).
//
// Coordinates: w (km) is distance from the ridge, growing to the LEFT on screen
// (toward the trench and the continent). Depth below sea level uses two
// vertical scales: the water column (and everything in it: the sea floor,
// seamount and reef) uses V.A px per metre; rock below the sea floor uses V.B px
// per km, measured down from the local sea floor. Both are exaggerated and the
// factors are drawn on the scale bar.

import * as Wd from './world.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, f) => a + (b - a) * f;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
export const LABEL_FONT = '600 12.5px system-ui,-apple-system,"Hiragino Sans","Noto Sans CJK JP","Yu Gothic",sans-serif';
const NUM_FONT = '600 12px system-ui,-apple-system,"Hiragino Sans","Noto Sans CJK JP",sans-serif';

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// Tileable value noise, w x h, cells cx by cy.
function noise(w, h, cx, cy, seed) {
  const r = rng(seed), gx = Math.max(1, Math.round(w / cx)), gy = Math.max(1, Math.round(h / cy));
  const g = new Float32Array(gx * gy);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = (y / h) * gy, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
    const r0 = (y0 % gy) * gx, r1 = ((y0 + 1) % gy) * gx;
    for (let x = 0; x < w; x++) {
      const fx = (x / w) * gx, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
      const c0 = x0 % gx, c1 = (x0 + 1) % gx;
      const a = mix(g[r0 + c0], g[r0 + c1], sx), b = mix(g[r1 + c0], g[r1 + c1], sx);
      out[y * w + x] = mix(a, b, sy);
    }
  }
  return out;
}

function overlayTex(w, h, layers, gain) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), im = x.createImageData(w, h), d = im.data;
  const ns = layers.map(([cx, cy, seed, amp]) => [noise(w, h, cx, cy, seed), amp]);
  for (let i = 0; i < w * h; i++) {
    let v = 0; for (const [n, a] of ns) v += (n[i] - 0.5) * a;
    const k = i * 4, al = Math.min(255, Math.abs(v) * gain * 255);
    const c8 = v > 0 ? 255 : 0;
    d[k] = d[k + 1] = d[k + 2] = c8; d[k + 3] = al;
  }
  x.putImageData(im, 0, 0);
  return c;
}

function makeTextures() {
  const T = {};
  // Plate: long horizontal streaks and fine grain.
  T.plate = overlayTex(512, 192, [[128, 24, 3, 1], [40, 8, 5, 0.6], [8, 4, 7, 0.35]], 0.55);
  // Mantle: big soft blotches.
  T.mantle = overlayTex(384, 384, [[96, 96, 11, 1], [32, 32, 13, 0.5]], 0.5);
  // Basalt: pillow lava, drawn.
  const b = document.createElement('canvas'); b.width = b.height = 160;
  const bx = b.getContext('2d'), r = rng(21);
  for (let i = 0; i < 70; i++) {
    const x = r() * 160, y = r() * 160, rw = 6 + r() * 9, rh = rw * (0.55 + r() * 0.25);
    for (const dx of [-160, 0, 160]) for (const dy of [-160, 0, 160]) {
      bx.beginPath(); bx.ellipse(x + dx, y + dy, rw, rh, 0, 0, TAU);
      bx.strokeStyle = 'rgba(10,30,14,.35)'; bx.lineWidth = 1.2; bx.stroke();
      bx.beginPath(); bx.ellipse(x + dx - rw * 0.25, y + dy - rh * 0.35, rw * 0.45, rh * 0.25, 0, 0, TAU);
      bx.fillStyle = 'rgba(190,240,190,.07)'; bx.fill();
    }
  }
  T.basalt = b;
  return T;
}

// Fill a clip region with a texture tiled from an offset.
function tile(ctx, img, x0, y0, x1, y1, ox, oy, alpha) {
  const w = img.width, h = img.height;
  ctx.globalAlpha = alpha;
  let sx = ((ox % w) + w) % w - w, sy = ((oy % h) + h) % h - h;
  for (let x = x0 + sx; x < x1; x += w) for (let y = y0 + sy; y < y1; y += h) ctx.drawImage(img, x, y);
  ctx.globalAlpha = 1;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const tex = makeTextures();
  let W = 0, H = 0, dpr = 1;

  function resize(w, h, d) {
    W = w; H = h; dpr = d;
    canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
  }

  // ------- geometry helpers bound to a view -------
  function geo(V) {
    const yF = (w) => V.seaY + Wd.floorDepth(w) * V.A;           // sea-floor y (before the trench axis)
    const xT = V.x(Wd.W_TRENCH);
    const yT = V.seaY + Wd.floorDepth(Wd.W_TRENCH) * V.A;
    const LT = Wd.plateThick(Wd.W_TRENCH) * V.B;
    // Subducting slab: below the trench axis, bending down in screen space.
    const slabTop = (x) => { const d = xT - x; return yT + d * 0.34 + d * d * 0.0011; };
    const top = (x, w) => (w <= Wd.W_TRENCH ? yF(w) : slabTop(x));
    const base = (x, w) => (w <= Wd.W_TRENCH ? yF(w) + Wd.plateThick(w) * V.B : slabTop(x) + LT * (1 + (xT - x) * 0.0012));
    return { yF, xT, yT, top, base, LT };
  }

  // ------- layers -------
  function sky(V, S) {
    const g = ctx.createLinearGradient(0, 0, 0, V.seaY);
    g.addColorStop(0, '#07090c'); g.addColorStop(0.6, '#0b1219'); g.addColorStop(1, '#16293a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, V.seaY + 1);
    const h = ctx.createLinearGradient(0, V.seaY - 40, 0, V.seaY);
    h.addColorStop(0, 'rgba(150,205,225,0)'); h.addColorStop(1, 'rgba(150,205,225,.16)');
    ctx.fillStyle = h; ctx.fillRect(0, V.seaY - 40, W, 40);
  }

  function water(V, S) {
    const y0 = V.seaY, A = V.A, warm = S.warm ?? 0.5;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + 8000 * A);
    const top = warm > 0.5 ? mixColor('#a9dfe6', '#b6ead8', (warm - 0.5) * 2) : mixColor('#9cc3d6', '#a9dfe6', warm * 2);
    g.addColorStop(0, top);
    g.addColorStop(Math.min(0.02, 150 / 8000 + 0.001), '#6fbdd4');
    g.addColorStop(800 / 8000, '#3a8bb0');
    g.addColorStop(2500 / 8000, '#1a5579');
    g.addColorStop(5000 / 8000, '#0d3150');
    g.addColorStop(1, '#081d31');
    // only as deep as the deepest water can be (the plate and mantle cover the rest)
    const yMax = Math.min(H, y0 + (6400 + Wd.TRENCH_EXTRA + 300) * A);
    ctx.fillStyle = g; ctx.fillRect(0, y0, W, yMax - y0);
  }

  function shafts(V, S) {
    const y0 = V.seaY, len = 2600 * V.A, t = S.reduced ? 0 : S.time;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const cx = W * (0.08 + i * 0.145) + Math.sin(t * 0.13 + i * 1.7) * 24;
      const w0 = 18 + (i % 3) * 14, spread = 0.35 + (i % 2) * 0.2;
      const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
      const a = 0.05 + 0.025 * Math.sin(t * 0.4 + i * 2.1);
      g.addColorStop(0, `rgba(220,245,255,${a.toFixed(3)})`); g.addColorStop(1, 'rgba(220,245,255,0)');
      ctx.fillStyle = g; ctx.beginPath();
      ctx.moveTo(cx - w0 / 2, y0); ctx.lineTo(cx + w0 / 2, y0);
      ctx.lineTo(cx + w0 / 2 + len * spread * 0.5, y0 + len); ctx.lineTo(cx - w0 / 2 + len * spread * 0.2, y0 + len);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function surface(V, S) {
    const y0 = V.seaY, t = S.reduced ? 0 : S.time;
    ctx.beginPath();
    for (let x = 0; x <= W + 8; x += 8) {
      const y = y0 + Math.sin(x * 0.045 + t * 1.3) * 0.9 + Math.sin(x * 0.013 - t * 0.7) * 0.7;
      x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.strokeStyle = 'rgba(240,252,255,.9)'; ctx.lineWidth = 1.4; ctx.stroke();
    const g = ctx.createLinearGradient(0, y0, 0, y0 + 26);
    g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, y0, W, 26);
  }

  // Points along the plate: [x, top y, base y, w].
  function platePts(V, G) {
    const pts = [];
    for (let x = -12; x <= W + 12; x += 3) { const w = V.w(x); pts.push([x, G.top(x, w), G.base(x, w), w]); }
    return pts;
  }

  // Everything below the plate (and below the continent): hot asthenosphere.
  function mantle(V, S, G, pts) {
    const yTop = V.seaY + 2400 * V.A;
    const moho = V.seaY + 7000 * V.A + 32 * V.B;
    ctx.save(); ctx.beginPath();
    pts.forEach(([x, t, b, w], i) => { const y = w > Wd.W_TRENCH ? Math.min(t, moho) : b - 4; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.lineTo(W + 12, H); ctx.lineTo(-12, H); ctx.closePath(); ctx.clip();
    const g = ctx.createLinearGradient(0, yTop, 0, H);
    g.addColorStop(0, '#7a3a22'); g.addColorStop(0.35, '#5a2617'); g.addColorStop(1, '#2a100a');
    ctx.fillStyle = g; ctx.fillRect(0, yTop, W, H - yTop);
    const t = S.reduced ? 0 : S.time;
    tile(ctx, tex.mantle, 0, yTop, W, H, -S.drift / V.kmPerPx * 0.15 + t * 2, -t * 3, 0.22);
    // faint flow lines: the mantle under the plate is dragged along with it
    const xr = V.x(0);
    ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    for (const side of [1, -1]) {
      const x0 = side > 0 ? -12 : Math.max(-12, xr), x1 = side > 0 ? Math.min(W + 12, xr) : W + 12;
      if (x1 - x0 < 40) continue;
      for (let k = 1; k <= 4; k++) {
        ctx.beginPath(); let started = false;
        for (const [x, , b, w] of pts) {
          if (x < x0 || x > x1 || w > Wd.W_TRENCH - 50) continue;
          const y = Math.min(H - 4, b + k * k * 9 + 10);
          started ? ctx.lineTo(x, y) : (ctx.moveTo(x, y), started = true);
        }
        ctx.setLineDash([3, 22 + k * 4]);
        ctx.lineDashOffset = (side * (S.drift / V.kmPerPx) * (0.9 / k)) % 400;
        ctx.strokeStyle = `rgba(255,200,150,${(0.2 - k * 0.035).toFixed(3)})`;
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    // ridge upwelling glow
    if (xr > -300 && xr < W + 300) {
      const yb = V.seaY + Wd.floorDepth(0) * V.A;
      const rg = ctx.createRadialGradient(xr, yb + 10, 4, xr, yb + 80, 230);
      rg.addColorStop(0, 'rgba(255,190,90,.85)'); rg.addColorStop(0.25, 'rgba(255,120,50,.45)'); rg.addColorStop(1, 'rgba(255,90,40,0)');
      ctx.fillStyle = rg; ctx.fillRect(xr - 260, yb - 20, 520, H);
    }
    ctx.restore();
  }

  function plume(V, S, G) {
    const h = S.hotspot; if (!h || h.on <= 0) return;
    const x = V.x(h.w); if (x < -200 || x > W + 200) return;
    const yb = G.yF(h.w) + Wd.plateThick(h.w) * V.B;   // base of the plate
    const wpx = clamp(90 / V.kmPerPx, 26, 70), t = S.reduced ? 0 : S.time, a = h.on;
    ctx.save();
    // column
    const g = ctx.createLinearGradient(x - wpx, 0, x + wpx, 0);
    g.addColorStop(0, 'rgba(255,120,40,0)'); g.addColorStop(0.35, `rgba(255,150,60,${0.55 * a})`);
    g.addColorStop(0.5, `rgba(255,225,150,${0.85 * a})`); g.addColorStop(0.65, `rgba(255,150,60,${0.55 * a})`); g.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = g; ctx.beginPath();
    ctx.moveTo(x - wpx * 0.55, H); ctx.bezierCurveTo(x - wpx * 0.5, yb + 120, x - wpx * 0.4, yb + 40, x - wpx * 1.6, yb + 6);
    ctx.lineTo(x + wpx * 1.6, yb + 6); ctx.bezierCurveTo(x + wpx * 0.4, yb + 40, x + wpx * 0.5, yb + 120, x + wpx * 0.55, H);
    ctx.closePath(); ctx.fill();
    // head
    const hg = ctx.createRadialGradient(x, yb, 2, x, yb, wpx * 2.4);
    hg.addColorStop(0, `rgba(255,230,160,${0.9 * a})`); hg.addColorStop(0.4, `rgba(255,140,60,${0.5 * a})`); hg.addColorStop(1, 'rgba(255,100,40,0)');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.ellipse(x, yb, wpx * 2.4, wpx * 0.9, 0, 0, TAU); ctx.fill();
    // rising blobs
    ctx.globalCompositeOperation = 'lighter';
    const span = H - yb;
    for (let i = 0; i < 9; i++) {
      const f = ((t * 0.07 + i / 9) % 1);
      const y = H - f * span, r = 3 + 3 * Math.sin(i * 3.3) ** 2;
      ctx.fillStyle = `rgba(255,220,150,${(0.35 * Math.sin(f * Math.PI) * a).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x + Math.sin(i * 2 + t * 0.5) * wpx * 0.15, y, r, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function plate(V, S, G, pts) {
    const xr = V.x(0);
    const path = () => {
      ctx.beginPath();
      pts.forEach(([x, t], i) => (i ? ctx.lineTo(x, t) : ctx.moveTo(x, t)));
      for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][2]);
      ctx.closePath();
    };
    // body
    const yMin = V.seaY + 2400 * V.A, yMax = Math.min(H, V.zoneB + 120);
    const g = ctx.createLinearGradient(0, yMin, 0, yMax);
    g.addColorStop(0, '#c2b4e0'); g.addColorStop(0.3, '#a99ac8'); g.addColorStop(0.75, '#8a77b4'); g.addColorStop(1, '#6e5a98');
    ctx.save(); path(); ctx.fillStyle = g; ctx.fill(); ctx.clip();
    // texture, moving with the plate (left of the ridge moves left, right moves right)
    const dpx = S.drift / V.kmPerPx;
    ctx.save(); ctx.beginPath(); ctx.rect(-20, 0, Math.max(0, xr + 20), H); ctx.clip();
    tile(ctx, tex.plate, -20, yMin - 10, Math.min(W, xr), H, -dpx, 0, 0.32); ctx.restore();
    if (xr < W) { ctx.save(); ctx.beginPath(); ctx.rect(xr, 0, W - xr + 20, H); ctx.clip();
      tile(ctx, tex.plate, xr, yMin - 10, W + 20, H, dpx, 0, 0.32); ctx.restore(); }
    // warm base: the plate's lower boundary is a thermal one
    ctx.globalCompositeOperation = 'source-atop';
    ctx.beginPath();
    pts.forEach(([x, , b], i) => (i ? ctx.lineTo(x, b - 16) : ctx.moveTo(x, b - 16)));
    for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][2] + 2);
    ctx.closePath(); ctx.fillStyle = 'rgba(170,90,110,.35)'; ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // oceanic crust band (top ~7 km)
    ctx.beginPath();
    pts.forEach(([x, t], i) => (i ? ctx.lineTo(x, t) : ctx.moveTo(x, t)));
    for (let i = pts.length - 1; i >= 0; i--) {
      const [x, t, b] = pts[i]; ctx.lineTo(x, Math.min(b, t + 7 * V.B));
    }
    ctx.closePath(); ctx.fillStyle = 'rgba(70,58,120,.28)'; ctx.fill();
    // motion chevrons, attached to the plate
    chevrons(V, S, G);
    ctx.restore();
    // top edge
    ctx.beginPath(); pts.forEach(([x, t], i) => (i ? ctx.lineTo(x, t) : ctx.moveTo(x, t)));
    ctx.strokeStyle = 'rgba(225,215,245,.55)'; ctx.lineWidth = 1; ctx.stroke();
    // chert: thin orange layer that thickens with age (pelagic sediment)
    if (S.chert) {
      ctx.beginPath();
      const up = pts.map(([x, t, , w]) => [x, t, w]);
      up.forEach(([x, t], i) => (i ? ctx.lineTo(x, t) : ctx.moveTo(x, t)));
      for (let i = up.length - 1; i >= 0; i--) {
        const [x, t, w] = up[i]; const th = clamp(Wd.ageAt(w) / 22, 0, 4.2) * S.chert;
        ctx.lineTo(x, t - th);
      }
      ctx.closePath(); ctx.fillStyle = '#e8902f'; ctx.fill();
    }
    // ridge axis: magma lens and a small V-notch
    if (xr > -40 && xr < W + 40) {
      const y = G.yF(0), t = S.reduced ? 0 : S.time;
      const rg = ctx.createRadialGradient(xr, y + 6, 1, xr, y + 6, 22);
      const a = 0.85 + 0.15 * Math.sin(t * 2.3);
      rg.addColorStop(0, `rgba(255,236,170,${a})`); rg.addColorStop(0.5, 'rgba(255,140,50,.55)'); rg.addColorStop(1, 'rgba(255,100,40,0)');
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(xr, y + 6, 22, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff9d4d'; ctx.beginPath(); ctx.moveTo(xr - 7, y - 1); ctx.lineTo(xr + 7, y - 1); ctx.lineTo(xr, y + 9); ctx.closePath(); ctx.fill();
    }
    return pts;
  }

  function chevrons(V, S, G) {
    const sp = 320, d = ((S.drift % sp) + sp) % sp;
    ctx.strokeStyle = 'rgba(245,240,255,.38)'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let k = 0; k < 40; k++) {
      for (const sgn of [1, -1]) {
        const w = sgn * (k * sp + d + sp * 0.5);
        if (w > Wd.W_TRENCH - 120) continue;
        const x = V.x(w); if (x < -10 || x > W + 10) continue;
        const L = Wd.plateThick(w) * V.B; if (L < 18) continue;
        const y = G.yF(w) + L * 0.45, s = Math.min(6, L * 0.14);
        ctx.beginPath(); ctx.moveTo(x + s * sgn, y - s); ctx.lineTo(x - s * sgn * 0.2, y); ctx.lineTo(x + s * sgn, y + s); ctx.stroke();
      }
    }
  }

  // Continental margin with accretionary wedge and trench fill (chapter 2 end).
  function margin(V, S, G) {
    const xT = G.xT; if (xT < -50) return;
    const kp = V.kmPerPx, yT = G.yT;
    const land = V.seaY - 8, moho = V.seaY + 7000 * V.A + 32 * V.B;
    const xAt = (km) => xT - km / kp;           // km to the left of the trench axis
    const surf = (km) => {                     // overriding plate surface depth (y)
      if (km < 0) return yT;
      const f = smooth(0, 340, km);
      return mix(yT, land, f) + Math.sin(km * 0.05) * 2 * f;
    };
    ctx.save();
    // overriding plate (continent)
    ctx.beginPath(); ctx.moveTo(xT, yT);
    for (let km = 0; km <= 4000; km += 12) { const x = xAt(km); ctx.lineTo(x, surf(km)); if (x < -20) break; }
    ctx.lineTo(-20, moho); ctx.lineTo(-20, moho);
    // base: follow the slab top until the moho line
    const pts = [];
    for (let x = xT; x > -20; x -= 6) { const y = G.top(x, Wd.W_TRENCH + 1); pts.push([x, Math.min(y, moho)]); }
    for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    const cg = ctx.createLinearGradient(0, land, 0, moho);
    cg.addColorStop(0, '#d6a86a'); cg.addColorStop(0.35, '#b98a55'); cg.addColorStop(1, '#6d4f36');
    ctx.fillStyle = cg; ctx.fill();
    ctx.clip();
    tile(ctx, tex.plate, -20, land - 10, xT + 10, moho + 20, 0, 0, 0.25);
    // accretionary wedge: tan with swirls and white thrust lines, near the trench
    const wedgeKm = 260;
    const bottomAt = (km) => { const x = xAt(km); return Math.min(G.top(x, Wd.W_TRENCH + 1), moho); };
    ctx.beginPath(); ctx.moveTo(xT, yT);
    for (let km = 0; km <= wedgeKm; km += 8) ctx.lineTo(xAt(km), surf(km));
    // backstop: a landward-dipping boundary with the older continent
    ctx.lineTo(xAt(wedgeKm * 0.62), bottomAt(wedgeKm * 0.62));
    for (let km = wedgeKm * 0.62; km >= 0; km -= 8) ctx.lineTo(xAt(km), bottomAt(km));
    ctx.closePath(); ctx.fillStyle = '#d9b98a'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.strokeStyle = 'rgba(180,110,50,.55)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      for (let km = 0; km <= wedgeKm; km += 6) {
        const x = xAt(km), yt = surf(km), yb = bottomAt(km), f = (i + 0.5) / 9;
        const y = mix(yt, yb, f) + Math.sin(km * 0.09 + i * 1.7) * 3;
        km ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.2;
    for (let i = 1; i <= 4; i++) {
      const km = i * 55; const x0 = xAt(km - 30), x1 = xAt(km + 25);
      ctx.beginPath(); ctx.moveTo(x0, G.top(x0, Wd.W_TRENCH + 1) - 2); ctx.quadraticCurveTo(xAt(km), mix(surf(km), G.top(xAt(km), Wd.W_TRENCH + 1), 0.5), x1, surf(km + 25) + 1); ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
    // trench fill sediments at the axis
    ctx.beginPath();
    const fillKm = 70;
    ctx.moveTo(xAt(-fillKm), G.yF(Wd.W_TRENCH - fillKm));
    for (let km = -fillKm; km <= 20; km += 5) {
      const x = xAt(km), yb = km < 0 ? G.yF(Wd.W_TRENCH + km) : G.top(x, Wd.W_TRENCH + 1);
      const yt = Math.min(yb, yT - 6 * (1 - Math.abs(km) / fillKm));
      ctx.lineTo(x, yt);
    }
    ctx.lineTo(xAt(20), G.top(xAt(20), Wd.W_TRENCH + 1));
    for (let km = 20; km >= -fillKm; km -= 5) { const x = xAt(km); ctx.lineTo(x, km < 0 ? G.yF(Wd.W_TRENCH + km) : G.top(x, Wd.W_TRENCH + 1)); }
    ctx.closePath(); ctx.fillStyle = '#c9a878'; ctx.fill();
  }

  // ------- seamount and reef -------
  function seamountPath(V, G, sm, inflate = 0) {
    const R = sm.R, n = 80, pts = [];
    for (let i = 0; i <= n; i++) {
      const r = -R + (2 * R * i) / n, w = sm.w + r;
      const base = (sm.floor ? sm.floor(w) : Wd.floorDepth(w));
      const h = Math.min(sm.pot * Wd.seamountShape(r, R), sm.cap);
      pts.push([V.x(w), V.seaY + (base - h + (sm.sink || 0)) * V.A - inflate * Wd.seamountShape(r, R)]);
    }
    return pts;
  }

  function floorPts(V, sm) {
    const R = sm.R, n = 40, out = [];
    for (let i = 0; i <= n; i++) {
      const w = sm.w - R + (2 * R * i) / n;
      out.push([V.x(w), V.seaY + ((sm.floor ? sm.floor(w) : Wd.floorDepth(w)) + (sm.sink || 0)) * V.A]);
    }
    return out;
  }

  function seamount(V, S, G, sm) {
    const pts = seamountPath(V, G, sm);
    const xs = pts.map((p) => p[0]);
    if (Math.max(...xs) < -20 || Math.min(...xs) > W + 20) return null;
    ctx.save();
    ctx.globalAlpha = sm.alpha ?? 1;
    const yTop = Math.min(...pts.map((p) => p[1])), yBot = Math.max(...pts.map((p) => p[1])) + 2;
    const g = ctx.createLinearGradient(0, yTop, 0, yBot);
    if (sm.ghost) { g.addColorStop(0, 'rgba(120,170,130,.55)'); g.addColorStop(1, 'rgba(60,110,75,.45)'); }
    else { g.addColorStop(0, '#5aa865'); g.addColorStop(0.5, '#3f8f4a'); g.addColorStop(1, '#2b6a35'); }
    // close along the sea floor so the plate's top (crust, chert) stays visible
    const fl = floorPts(V, sm);
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    for (let i = fl.length - 1; i >= 0; i--) ctx.lineTo(fl[i][0], fl[i][1] + 0.5);
    ctx.closePath();
    ctx.fillStyle = g; ctx.fill();
    if (!sm.ghost) {
      ctx.save(); ctx.clip();
      tile(ctx, tex.basalt, xs[0], yTop, xs[xs.length - 1], yBot + 6, -S.drift / V.kmPerPx, 0, 0.9);
      // light from the left (sea surface): shade the right flank
      const sh = ctx.createLinearGradient(xs[0], 0, xs[xs.length - 1], 0);
      sh.addColorStop(0, 'rgba(255,255,255,.08)'); sh.addColorStop(0.5, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,20,0,.25)');
      ctx.fillStyle = sh; ctx.fillRect(xs[0], yTop, xs[xs.length - 1] - xs[0], yBot - yTop + 6);
      ctx.restore();
      ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = 'rgba(200,250,200,.35)'; ctx.lineWidth = 1; ctx.stroke();
    } else {
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = 'rgba(210,240,215,.65)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
    const sx = V.x(sm.w);
    const summitY = V.seaY + (sm.floor ? sm.floor(sm.w) : Wd.floorDepth(sm.w)) * V.A - Math.min(sm.pot, sm.cap) * V.A;
    return { x: sx, y: summitY, yBase: yBot, left: xs[0], right: xs[xs.length - 1] };
  }

  // Island part above sea level while the volcano is active.
  function island(V, S, sm, info) {
    if (!sm.active || info.y > V.seaY - 0.5) return;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, V.seaY + 0.5); ctx.clip();
    const pts = seamountPath(V, null, sm);
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
    ctx.fillStyle = '#4b5a3a'; ctx.fill();
    ctx.restore();
  }

  // Eruption: underwater glow and bubbles, or smoke puffs from an island.
  function eruption(V, S, info, sm) {
    if (!sm.active) return;
    const t = S.reduced ? 0 : S.time, x = info.x, y = Math.max(info.y, V.seaY - 30);
    ctx.save();
    const rg = ctx.createRadialGradient(x, info.y + 4, 1, x, info.y + 4, 18);
    rg.addColorStop(0, 'rgba(255,220,140,.95)'); rg.addColorStop(0.5, 'rgba(255,110,40,.55)'); rg.addColorStop(1, 'rgba(255,80,30,0)');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x, info.y + 4, 18, 0, TAU); ctx.fill();
    if (info.y < V.seaY + 3) {
      for (let i = 0; i < 6; i++) {
        const f = (t * 0.25 + i / 6) % 1, r = 5 + f * 16;
        ctx.fillStyle = `rgba(170,170,175,${(0.55 * (1 - f)).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(x + Math.sin(i * 1.9) * 6 + f * 22, Math.min(y, V.seaY) - 6 - f * 60, r, 0, TAU); ctx.fill();
      }
    } else {
      for (let i = 0; i < 7; i++) {
        const f = (t * 0.3 + i / 7) % 1;
        ctx.fillStyle = `rgba(230,250,255,${(0.6 * (1 - f)).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(x + Math.sin(i * 2.3 + f * 6) * 5, info.y - f * (info.y - V.seaY), 1.6 + i % 2, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  }

  // Magma conduit from the plume head up through the plate.
  function conduit(V, S, G, sm, info) {
    if (!sm.active || !S.hotspot) return;
    const xh = V.x(S.hotspot.w), yb = G.yF(S.hotspot.w) + Wd.plateThick(S.hotspot.w) * V.B;
    const t = S.reduced ? 0 : S.time;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,120,40,.55)'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(xh, yb); ctx.bezierCurveTo(xh, mix(yb, info.yBase, 0.5), info.x, mix(yb, info.yBase, 0.4), info.x, info.y + 6); ctx.stroke();
    ctx.strokeStyle = `rgba(255,230,150,${0.75 + 0.2 * Math.sin(t * 3)})`; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.restore();
  }

  // The limestone cap and the living reef on top. Its walls continue the
  // volcano's flanks upward (a reef rim grows a little outward as it rises).
  function reefCap(V, S, sm, info) {
    const rf = sm.reef; if (!rf || (rf.thick < 1 && !rf.born)) return null;
    const A = V.A, kp = V.kmPerPx;
    const born = rf.born ?? 1;
    const thick = Math.max(rf.thick, 90 * born);              // a thin veneer when just born
    const thickPx = thick * A;
    const yBasalt = info.y, yTop = yBasalt - thickPx, cx = info.x;
    const H0 = Math.min(sm.pot, sm.cap);                       // planed edifice height
    const rAt = (dh) => Wd.flankRadius(sm.pot, sm.R, H0 - dh); // radius where the flank is dh below the top
    // the outer wall starts on the flank a little below the old summit and rises
    // with the flank's own slope (as seen on screen), so cap and cone read as one hill
    const rBk = rAt(thick * 0.9), rBot = rBk / kp;
    const yBot = yBasalt + thick * 0.9 * A;
    const q = Math.min(0.999, rBk / sm.R);
    const dhdr = sm.pot * 1.6 * Math.pow(1 - q * q, 0.6) * 2 * q / sm.R;   // m per km
    const slope = Math.max(0.15, dhdr * A * kp);                          // px per px
    const rTop = clamp(rBot - (yBot - yTop) / slope, Math.max(sm.rFlat * 0.8, 6) / kp, rBot - 2);
    ctx.save(); ctx.globalAlpha = (sm.alpha ?? 1) * born;
    ctx.beginPath();
    ctx.moveTo(cx - rBot, yBot);
    ctx.lineTo(cx - rTop, yTop + 1.5);
    ctx.lineTo(cx - rTop + 1.5, yTop); ctx.lineTo(cx + rTop - 1.5, yTop); ctx.lineTo(cx + rTop, yTop + 1.5);
    ctx.lineTo(cx + rBot, yBot);
    // back along the basalt surface
    for (let i = 20; i >= 0; i--) {
      const r = -rBot + (2 * rBot * i) / 20, rk = Math.abs(r) * kp;
      const h = Math.min(sm.pot * Wd.seamountShape(rk, sm.R), sm.cap);
      ctx.lineTo(cx + r, yBasalt + (H0 - h) * A);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(0, yTop, 0, yBot);
    if (sm.ghost) { g.addColorStop(0, 'rgba(200,215,225,.75)'); g.addColorStop(1, 'rgba(140,160,180,.6)'); }
    else { g.addColorStop(0, '#eef6fb'); g.addColorStop(0.35, '#cfe3f2'); g.addColorStop(1, '#9ec3e6'); }
    ctx.fillStyle = g; ctx.fill();
    if (!sm.ghost && thickPx > 6) {
      ctx.save(); ctx.clip();
      // bedding: one line per ~150 m of limestone
      const n = Math.floor(rf.thick / 150);
      ctx.strokeStyle = 'rgba(80,115,150,.32)'; ctx.lineWidth = 0.8;
      for (let i = 1; i <= n; i++) {
        const y = yBasalt - i * 150 * A; if (y < yTop + 2) break;
        ctx.beginPath(); ctx.moveTo(cx - rBot, y + Math.sin(i) * 1.2); ctx.quadraticCurveTo(cx, y - 1.2, cx + rBot, y + Math.cos(i) * 1.2); ctx.stroke();
      }
      // fusulinid hints: tiny spindles in the rock
      const r = rng(7);
      ctx.fillStyle = 'rgba(150,125,90,.5)';
      const count = Math.min(70, Math.floor(rTop * thickPx / 60));
      for (let i = 0; i < count; i++) {
        const x = cx + (r() * 2 - 1) * rTop * 0.95, y = yTop + 3 + r() * (thickPx - 5);
        ctx.beginPath(); ctx.ellipse(x, y, 2.4, 0.9, (r() - 0.5) * 0.6, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    // living surface: coral tufts; drowned: dark crust
    if (rf.alive && !sm.ghost) {
      const r = rng(3), t = S.reduced ? 0 : S.time;
      const cols = ['#f2a7b5', '#f6c07a', '#7fd6c2', '#ffffff', '#e98aa0'];
      for (let x = cx - rTop + 1; x < cx + rTop - 1; x += 3) {
        const h = 1.5 + r() * 3.2, c = cols[Math.floor(r() * cols.length)];
        ctx.strokeStyle = c; ctx.lineWidth = 1.3; ctx.beginPath();
        ctx.moveTo(x, yTop); ctx.lineTo(x + Math.sin(t + x) * 0.4, yTop - h); ctx.stroke();
      }
    } else if (!rf.alive) {
      ctx.strokeStyle = sm.ghost ? 'rgba(70,70,80,.8)' : '#4a4d55'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx - rTop, yTop); ctx.lineTo(cx + rTop, yTop); ctx.stroke();
    }
    ctx.restore();
    return { x: cx, yTop, yBasalt, rTop, rBot };
  }

  // Magnifier showing what the reef is made of.
  function lens(V, S, cap, L, labels) {
    if (!cap) return null;
    const R = clamp(Math.min(W, H) * 0.085, 50, 78);
    const cands = [[-1, 1.15], [1, 1.15], [-1, 2.1], [1, 2.1], [-1, 0.3], [1, 0.3]];
    let pos = null;
    for (const [sx, dy] of cands) {
      const x = cap.x + sx * (cap.rTop + R + 70), y = cap.yTop + R * dy + 10;
      const box = { x: x - R - 4, y: y - R - 4, w: 2 * R + 8, h: 2 * R + 8 };
      if (box.x < V.safe.l || box.x + box.w > V.safe.r || box.y < V.seaY + 4 || box.y + box.h > V.safe.b) continue;
      if (V.avoid.some((a) => overlap(a, box))) continue;
      pos = { x, y, box }; break;
    }
    if (!pos) return null;
    const { x, y } = pos, t = S.reduced ? 0 : S.time;
    ctx.save();
    // callout lines
    ctx.strokeStyle = 'rgba(240,250,255,.55)'; ctx.lineWidth = 1;
    const ang = Math.atan2(cap.yTop - y, cap.x - x);
    for (const s of [-1, 1]) {
      const a = ang + s * 1.2;
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * R, y + Math.sin(a) * R); ctx.lineTo(cap.x + s * 4 * Math.sign(x - cap.x || 1), cap.yTop); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.save(); ctx.clip();
    const g = ctx.createLinearGradient(0, y - R, 0, y + R);
    g.addColorStop(0, '#bfeaf2'); g.addColorStop(1, '#5fb3cf'); ctx.fillStyle = g; ctx.fillRect(x - R, y - R, 2 * R, 2 * R);
    // sand floor
    ctx.fillStyle = '#e9e0c8'; ctx.beginPath(); ctx.moveTo(x - R, y + R * 0.45);
    ctx.quadraticCurveTo(x, y + R * 0.3, x + R, y + R * 0.5); ctx.lineTo(x + R, y + R); ctx.lineTo(x - R, y + R); ctx.closePath(); ctx.fill();
    const k = R / 64;
    // corals (branching)
    const coral = (cx, cy, s, col, seed) => {
      const r = rng(seed); ctx.strokeStyle = col; ctx.lineCap = 'round';
      const br = (x0, y0, a, len, d) => {
        if (d > 4 || len < 2) return;
        const x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len;
        ctx.lineWidth = Math.max(1, (5 - d) * 1.1 * s); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        br(x1, y1, a - 0.45 - r() * 0.3, len * 0.72, d + 1); br(x1, y1, a + 0.45 + r() * 0.3, len * 0.72, d + 1);
      };
      br(cx, cy, -Math.PI / 2, 15 * s, 0);
    };
    coral(x - 30 * k, y + 26 * k, k, '#ee8fa3', 1);
    coral(x + 26 * k, y + 30 * k, k * 0.9, '#f3b46a', 2);
    coral(x + 4 * k, y + 34 * k, k * 0.7, '#f7f2ea', 3);
    // table coral
    ctx.fillStyle = '#86cdb9'; ctx.beginPath(); ctx.ellipse(x - 2 * k, y + 14 * k, 13 * k, 3 * k, 0, 0, TAU); ctx.fill();
    ctx.fillRect(x - 3 * k, y + 14 * k, 2.5 * k, 14 * k);
    // fusulinids: spindles with chamber lines
    const fus = [[x - 12 * k, y + 44 * k, 0.2], [x + 14 * k, y + 46 * k, -0.15], [x + 40 * k, y + 42 * k, 0.3], [x - 42 * k, y + 46 * k, -0.25]];
    for (const [fx, fy, a] of fus) {
      ctx.save(); ctx.translate(fx, fy); ctx.rotate(a);
      ctx.fillStyle = '#d8c39a'; ctx.beginPath(); ctx.ellipse(0, 0, 9 * k, 3.4 * k, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(120,90,50,.8)'; ctx.lineWidth = 0.8;
      for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.ellipse(0, 0, Math.abs(i) * 2.4 * k + 0.5, 3.2 * k, 0, -Math.PI / 2, Math.PI / 2, i < 0); ctx.stroke(); }
      ctx.restore();
    }
    // a few fish, as in the pamphlet
    for (let i = 0; i < 3; i++) {
      const fx = x - R + ((t * 9 + i * 41) % (2 * R + 20)) - 10, fy = y - R * 0.45 + i * 13 * k;
      ctx.fillStyle = '#2f6fb3'; ctx.beginPath(); ctx.ellipse(fx, fy, 5 * k, 2.4 * k, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(fx - 4 * k, fy); ctx.lineTo(fx - 8 * k, fy - 3 * k); ctx.lineTo(fx - 8 * k, fy + 3 * k); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.strokeStyle = 'rgba(240,250,255,.85)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    if (L.coral) labels.push({ text: L.coral, ax: x - 30 * k, ay: y + 8 * k, dx: -1, dy: -0.35, dist: R + 36, pri: 3 });
    if (L.fusulinid) labels.push({ text: L.fusulinid, ax: x + 14 * k, ay: y + 46 * k, dx: 0.35, dy: 1, dist: R * 0.55 + 20, pri: 3 });
    return pos.box;
  }

  function arrow(x0, y0, x1, y1, col, w = 3) {
    const a = Math.atan2(y1 - y0, x1 - x0), h = 9;
    ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 - Math.cos(a) * h * 0.8, y1 - Math.sin(a) * h * 0.8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - Math.cos(a - 0.45) * h * 1.4, y1 - Math.sin(a - 0.45) * h * 1.4);
    ctx.lineTo(x1 - Math.cos(a + 0.45) * h * 1.4, y1 - Math.sin(a + 0.45) * h * 1.4); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function probe(V, S, G, P) {
    const x = V.x(P.w); if (x < 0 || x > W) return null;
    const yf = G.yF(P.w), yb = yf + Wd.plateThick(P.w) * V.B;
    ctx.save();
    ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x, V.seaY); ctx.lineTo(x, yb); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
    for (const y of [V.seaY, yf, yb]) { ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y); ctx.stroke(); }
    // marker on the sea floor
    ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.moveTo(x, yf - 2); ctx.lineTo(x - 6, yf - 12); ctx.lineTo(x + 6, yf - 12); ctx.closePath(); ctx.fill();
    ctx.restore();
    return { x, ySea: V.seaY, yf, yb };
  }

  // ------- labels -------
  function overlap(a, b) { return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; }

  function drawLabels(V, labels, reserved) {
    ctx.save(); ctx.font = LABEL_FONT; ctx.textBaseline = 'middle';
    const placed = reserved.slice();
    labels.sort((a, b) => (b.pri || 0) - (a.pri || 0));
    for (const L of labels) {
      const tw = ctx.measureText(L.text).width, bw = tw + 14, bh = 22;
      const d = L.dist ?? 34, ox = L.dx ?? 0, oy = L.dy ?? -1;
      const tries = [[ox, oy], [ox, oy * 1.9], [-ox || 1, oy], [ox, -oy], [ox * 2 || 1.4, oy * 0.3], [-(ox * 2 || 1.4), oy * 0.3], [ox, -oy * 1.9], [0, oy * 2.8]];
      let best = null;
      for (const [tx, ty] of tries) {
        let cx = L.ax + tx * d, cy = L.ay + ty * d;
        let box = { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
        box.x = clamp(box.x, V.safe.l, V.safe.r - bw); box.y = clamp(box.y, V.safe.t, V.safe.b - bh);
        const avoidOk = L.inLens ? !V.avoid.some((a) => overlap(a, box)) : !V.avoid.some((a) => overlap(a, box));
        if (avoidOk && !placed.some((p) => overlap(p, box))) { best = box; break; }
        if (!best && !L.optional) best = null;
      }
      if (!best) { if (L.optional) continue; continue; }
      placed.push(best);
      // leader
      const bx = clamp(L.ax, best.x, best.x + best.w), by = clamp(L.ay, best.y, best.y + best.h);
      if (Math.hypot(bx - L.ax, by - L.ay) > 6 && !L.noLeader) {
        ctx.strokeStyle = 'rgba(243,236,220,.6)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(L.ax, L.ay); ctx.lineTo(bx, by); ctx.stroke();
        ctx.fillStyle = 'rgba(243,236,220,.9)'; ctx.beginPath(); ctx.arc(L.ax, L.ay, 2, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = L.bg || 'rgba(9,11,14,.66)';
      roundRect(best.x, best.y, best.w, best.h, 11); ctx.fill();
      ctx.fillStyle = L.color || '#f3ecdc';
      ctx.fillText(L.text, best.x + 7, best.y + bh / 2 + 0.5);
    }
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function numTag(x, y, text, align = 'left') {
    ctx.save(); ctx.font = NUM_FONT; ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 10;
    const bx = align === 'left' ? x : x - w;
    ctx.fillStyle = 'rgba(9,11,14,.72)'; roundRect(bx, y - 10, w, 20, 6); ctx.fill();
    ctx.fillStyle = '#ffe2a8'; ctx.fillText(text, bx + 5, y + 0.5);
    ctx.restore();
    return { x: bx - 2, y: y - 12, w: w + 4, h: 24 };
  }

  function scaleBar(V, S) {
    if (!S.scaleText) return;
    const target = V.kmPerPx * 120;
    const nice = [100, 200, 250, 500, 1000, 2000].reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a));
    const px = nice / V.kmPerPx, x = V.safe.l + 2, y = V.safe.b - 12;
    ctx.save(); ctx.strokeStyle = 'rgba(243,236,220,.8)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x, y); ctx.lineTo(x + px, y); ctx.lineTo(x + px, y - 4); ctx.stroke();
    ctx.font = '12px system-ui,-apple-system,"Hiragino Sans","Noto Sans CJK JP",sans-serif'; ctx.fillStyle = 'rgba(243,236,220,.85)'; ctx.textBaseline = 'bottom';
    ctx.shadowColor = 'rgba(0,0,0,.9)'; ctx.shadowBlur = 6;
    ctx.fillText(nice + ' km', x + 2, y - 5);
    ctx.fillText(S.scaleText, x + px + 10, y + 1);
    ctx.restore();
  }

  function bottomFade(V) {
    const y0 = V.safe.b - 10;
    const g = ctx.createLinearGradient(0, y0, 0, H);
    g.addColorStop(0, 'rgba(7,9,12,0)'); g.addColorStop(0.5, 'rgba(7,9,12,.45)'); g.addColorStop(1, 'rgba(7,9,12,.8)');
    ctx.fillStyle = g; ctx.fillRect(0, y0, W, H - y0);
  }

  // ------- frame -------
  function frame(V, S) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const G = geo(V), L = S.labels || {}, labels = [];
    sky(V, S); water(V, S); shafts(V, S);
    const pts = platePts(V, G);
    mantle(V, S, G, pts);
    plume(V, S, G);
    plate(V, S, G, pts);
    if (S.trench) margin(V, S, G);
    surface(V, S);

    // seamounts (ghosts first)
    const infos = [];
    for (const sm of (S.seamounts || []).slice().sort((a, b) => (b.ghost ? 1 : 0) - (a.ghost ? 1 : 0))) {
      const info = seamount(V, S, G, sm);
      if (!info) continue;
      island(V, S, sm, info);
      if (!sm.ghost) conduit(V, S, G, sm, info);
      const cap = reefCap(V, S, sm, info);
      eruption(V, S, info, sm);
      infos.push({ sm, info, cap });
    }

    // mantle rising under the ridge and spreading sideways
    if (S.upwell) {
      const xr0 = V.x(0);
      if (xr0 > 30 && xr0 < W - 30) {
        const y = G.yF(0), d = 70 / V.kmPerPx;
        arrow(xr0, y + 120, xr0, y + 34, 'rgba(255,214,150,.85)', 2.5);
        for (const s of [-1, 1]) {
          const w0 = s * -350, w1 = s * -900;
          const x0 = V.x(w0), x1 = V.x(w1);
          const y0 = G.yF(w0) + Wd.plateThick(w0) * V.B + 16, y1 = G.yF(w1) + Wd.plateThick(w1) * V.B + 16;
          if (x0 > 0 && x0 < W && Math.abs(x1 - x0) > 3 * d * 0 + 30) arrow(x0, y0, x1, y1, 'rgba(255,214,150,.6)', 2);
        }
      }
    }

    // probe
    let pr = null;
    if (S.probe) pr = probe(V, S, G, S.probe);

    // arrows: reef grows up, plate sinks
    const main = infos.find((o) => !o.sm.ghost);
    if (main && S.arrows) {
      const { info, cap } = main;
      if (S.arrows.grow && cap) {
        const x = info.x - (cap.rTop + 26);
        arrow(x, cap.yBasalt + 8, x, Math.max(V.seaY + 6, cap.yTop - 22), '#fff3c4');
        if (L.growUp) labels.push({ text: L.growUp, ax: x, ay: cap.yTop - 18, dx: -1.4, dy: -0.3, pri: 5 });
      }
      if (S.arrows.sink) {
        const x = info.right + 16, yb = info.yBase - 30;
        arrow(x, yb - 46, x, yb + 10, '#bcd7ff');
        if (L.sinkDown) labels.push({ text: L.sinkDown, ax: x, ay: yb - 18, dx: 1.5, dy: 0.2, pri: 5 });
      }
    }
    // plate-motion arrow along the sea floor
    if (S.motionArrow) {
      const x0 = clamp(V.x(S.motionArrow.from), 40, W - 40), x1 = clamp(V.x(S.motionArrow.to), 40, W - 40);
      if (Math.abs(x1 - x0) > 60) {
        const y = Math.max(G.yF(V.w(x0)), G.yF(V.w(x1))) + 4 + 22 * V.B / 2;
        arrow(x0, y, x1, y, 'rgba(255,255,255,.55)', 2);
      }
    }

    // lens
    const reserved = [];
    if (S.lens && main && main.cap) {
      const box = lens(V, S, main.cap, L, labels);
      if (box) reserved.push(box);
    }

    // in-picture numbers for the probe
    if (pr && S.probe.text) {
      const midW = (pr.ySea + pr.yf) / 2, midR = (pr.yf + pr.yb) / 2;
      const left = pr.x > W * 0.6;
      reserved.push(numTag(pr.x + (left ? -10 : 10), midW, S.probe.text.depth, left ? 'right' : 'left'));
      if (pr.yb - pr.yf > 18) reserved.push(numTag(pr.x + (left ? -10 : 10), midR, S.probe.text.thick, left ? 'right' : 'left'));
      reserved.push({ x: pr.x - 4, y: pr.ySea, w: 8, h: pr.yb - pr.ySea });
    }

    // labels
    const xr = V.x(0);
    const inView = (x) => x > V.safe.l && x < V.safe.r;
    if (L.sea) labels.push({ text: L.sea, ax: W * 0.22, ay: V.seaY + 0.12 * (V.zoneB - V.seaY), dx: 0, dy: 0, pri: 1, noLeader: true });
    if (L.ridge && inView(xr)) labels.push({ text: L.ridge, ax: xr, ay: G.yF(0) - 2, dx: 0, dy: -1.6, pri: 8 });
    if (L.plate) {
      const w = V.w(W * (xr < W * 0.6 ? 0.25 : 0.45));
      if (w > 30 && w < Wd.W_TRENCH - 100) labels.push({ text: L.plate, ax: V.x(w), ay: G.yF(w) + Wd.plateThick(w) * V.B * 0.55, dx: 0, dy: 0, pri: 6, noLeader: true, bg: 'rgba(40,30,70,.55)' });
    }
    if (L.mantle) labels.push({ text: L.mantle, ax: W * (xr > W * 0.5 ? 0.78 : 0.3), ay: Math.min(V.safe.b - 16, V.zoneB - 4), dx: 0, dy: 0, pri: 2, noLeader: true, bg: 'rgba(60,20,10,.55)' });
    if (L.hotspot && S.hotspot && inView(V.x(S.hotspot.w))) {
      const x = V.x(S.hotspot.w), yb = G.yF(S.hotspot.w) + Wd.plateThick(S.hotspot.w) * V.B;
      labels.push({ text: L.hotspot, ax: x, ay: yb + 40, dx: 1.6, dy: 0.6, pri: 7 });
    }
    if (main) {
      const { info, cap, sm } = main;
      if (L.seamount && inView(info.x)) labels.push({ text: L.seamount, ax: info.x + (info.right - info.x) * 0.45, ay: mix(info.y, info.yBase, 0.55), dx: 1.5, dy: 0.2, pri: 7 });
      if (L.reef && cap && sm.reef.alive) labels.push({ text: L.reef, ax: cap.x, ay: cap.yTop - 2, dx: 0.4, dy: -1.3, pri: 9 });
      if (L.limestone && cap && cap.yBasalt - cap.yTop > 8) labels.push({ text: L.limestone, ax: cap.x + cap.rTop * 0.6, ay: (cap.yTop + cap.yBasalt) / 2, dx: 1.6, dy: 0.5, pri: 8 });
      if (L.drowned && cap && !sm.reef.alive) labels.push({ text: L.drowned, ax: cap.x, ay: cap.yTop, dx: 0.5, dy: -1.3, pri: 9 });
    }
    for (const o of infos) if (o.sm.ghost && o.sm.label && inView(o.info.x)) {
      labels.push({ text: o.sm.label, ax: o.info.x, ay: (o.cap ? o.cap.yTop : o.info.y) - 2, dx: 0.3, dy: -1.5, pri: 6, color: '#d8e8ee' });
    }
    if (S.trench) {
      if (L.trench && inView(G.xT)) labels.push({ text: L.trench, ax: G.xT, ay: G.yT + 2, dx: 0.6, dy: 1.3, pri: 8 });
      const xc = G.xT - 520 / V.kmPerPx;
      if (L.continent && xc > V.safe.l + 20) labels.push({ text: L.continent, ax: Math.max(V.safe.l + 60, xc), ay: V.seaY - 6, dx: 0, dy: -1, pri: 7 });
      const xw = G.xT - 120 / V.kmPerPx;
      if (L.accretion && inView(xw)) labels.push({ text: L.accretion, ax: xw, ay: mix(V.seaY, G.yT, 0.6) + 6, dx: -0.8, dy: 1.6, pri: 6 });
    }
    if (L.chert && S.chert) {
      const w = V.w(W * 0.3); if (w > 200 && w < Wd.W_TRENCH - 200) labels.push({ text: L.chert, ax: V.x(w), ay: G.yF(w) - 2, dx: -0.4, dy: -1.6, pri: 4 });
    }
    if (L.panthalassa) labels.push({ text: L.panthalassa, ax: W * 0.24, ay: V.seaY + 0.2 * (V.zoneB - V.seaY), dx: 0, dy: 0, pri: 4, noLeader: true, bg: 'rgba(9,30,50,.5)' });

    scaleBar(V, S);
    bottomFade(V);
    drawLabels(V, labels, reserved);
  }

  // Pieces that other pictures (chapter 3's collision) draw with, for one look.
  const kit = { tex, tile, sky, water, shafts, surface, bottomFade, drawLabels, arrow, roundRect };
  return { resize, frame, ctx, kit };
}

function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function mixColor(a, b, f) {
  const A = hex(a), B = hex(b); f = clamp(f, 0, 1);
  return `rgb(${Math.round(mix(A[0], B[0], f))},${Math.round(mix(A[1], B[1], f))},${Math.round(mix(A[2], B[2], f))})`;
}
