// Runs the physics and turns it into frames for a Track. Used by the worker,
// by the main thread if workers are not available, and by tools/bake.mjs.

import { createSim, GEO, plateY } from './physics.js';
import { Q, DEAD, STEP, SURF_N, SURF_X0, SURF_DX } from './track.js';

export class Runner {
  constructor(params, seed) { this.sim = createSim(params, seed); this.sent = 0; this.next = 0; this.chunk = 40; }

  /** Statics of grains added since the last call (or null). */
  statics() {
    const s = this.sim, a = this.sent, n = s.N - a; if (n <= 0) return null;
    const mat = s.mat.slice(a, a + n), rad = new Uint8Array(n), strat = new Int16Array(n);
    for (let i = 0; i < n; i++) { rad[i] = Math.min(255, Math.round(s.r[a + i] * 64)); strat[i] = Math.max(-32000, Math.min(32000, Math.round(s.strat[a + i] * 64))); }
    this.sent = s.N; return { from: a, mat, rad, strat };
  }

  frame() {
    const s = this.sim, n = s.N, pos = new Int16Array(n * 2), top = new Float32Array(SURF_N).fill(-1e9);
    for (let i = 0; i < n; i++) {
      if (!s.alive[i]) { pos[2 * i] = pos[2 * i + 1] = DEAD; continue; }
      const x = s.x[i], y = s.y[i];
      pos[2 * i] = Math.round(x * Q); pos[2 * i + 1] = Math.round(y * Q);
      const k = Math.floor((x - SURF_X0) / SURF_DX); if (k >= 0 && k < SURF_N && y + s.r[i] > top[k]) top[k] = y + s.r[i];
    }
    const surf = Array.from(top, (v, k) => (v < -1e8 ? null : Math.round(v * 10) / 10));
    const q = s.stats(), c = q.cap, R = (v, k = 10) => (v === null || v === undefined || !isFinite(v) ? null : Math.round(v * k) / k), ev = {};
    for (const k in q.ev) if (q.ev[k] !== null) ev[k] = R(q.ev[k]);
    const meta = { smX: R(q.smX, 100), join: R(q.capJoined, 100), guided: q.guided ? 1 : 0, ev, surf,
      cap: c.n ? { frac: R(c.frac, 100), x: R(c.x, 100), y: R(c.y, 100), x0: R(c.xmin), x1: R(c.xmax), top: R(c.top), lo: R(c.lo), turn: R(((c.turn % 360) + 360) % 360), cover: R(q.cover) } : null };
    if (q.splay) meta.splay = q.splay.ids;
    return { T: s.travel, pos, meta };
  }

  /** Advance until plate travel reaches `to`, handing a frame to cb every STEP units. Stops after `ms`. */
  advance(to, cb, ms = 1e9) {
    const t0 = now();
    if (this.next === 0) { this.next = STEP; cb(this.frame()); }
    while (this.sim.travel < to) {
      while (this.sim.travel < this.next) { this.sim.step(this.chunk); if (now() - t0 > ms && this.sim.travel < this.next) return false; }
      cb(this.frame()); this.next += STEP;
      if (now() - t0 > ms) return false;
    }
    return true;
  }
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
export { GEO, plateY };
