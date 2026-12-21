// A recording of a collision run: what the picture needs, and nothing else.
// The same class holds the story's baked run (data/ch3-story.json) and the
// live run of explore mode, so both are drawn by the same code and can be
// scrubbed back and forth.
//
// Positions are Int16 at 1/64 unit; DEAD marks a grain that does not exist yet
// or has gone down with the plate.

export const Q = 64;
export const DEAD = -32768;
export const STEP = 4;          // plate travel between frames, units
export const SURF_N = 152, SURF_X0 = -30, SURF_DX = 2.5;   // surface profile bins

export class Track {
  constructor() { this.n = 0; this.mat = new Uint8Array(0); this.rad = new Uint8Array(0); this.strat = new Int16Array(0); this.frames = []; this.r0 = 1; this.version = 0; }

  addStatics(from, mat, rad, strat) {
    const n = from + mat.length;
    const grow = (A, src) => { const a = new A.constructor(n); a.set(A.subarray(0, from)); a.set(src, from); return a; };
    this.mat = grow(this.mat, mat); this.rad = grow(this.rad, rad); this.strat = grow(this.strat, strat);
    this.n = n; this.version++;
  }
  /** frame: {T, pos: Int16Array(2 * count), meta} */
  push(frame) { this.frames.push(frame); }
  get head() { return this.frames.length ? this.frames[this.frames.length - 1].T : 0; }

  /** The two frames around plate travel T, and the fraction between them. */
  at(T) {
    const F = this.frames; if (!F.length) return null;
    let lo = 0, hi = F.length - 1;
    if (T >= F[hi].T) return { a: F[hi], b: F[hi], f: 0 };
    if (T <= F[0].T) return { a: F[0], b: F[Math.min(1, hi)], f: 0 };
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (F[m].T <= T) lo = m; else hi = m; }
    return { a: F[lo], b: F[hi], f: (T - F[lo].T) / (F[hi].T - F[lo].T) };
  }
}

// ---------- file format of the baked run ----------
// {v, r0, params, seed, n, step, statics: b64, frames: [{T, m: meta, p: b64}]}
// p: per frame, for every grain born so far, the difference from the previous
// frame (Int16, wrapping), low bytes then high bytes. Small numbers in byte
// planes compress well when the host gzips the JSON.
const enc = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); };
const dec = (b) => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

export function encode(track, info) {
  const n = track.n, st = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { st[i] = track.mat[i]; st[n + i] = track.rad[i]; st[2 * n + i] = track.strat[i] & 255; st[3 * n + i] = (track.strat[i] >> 8) & 255; }
  let prev = new Int16Array(0);
  const frames = track.frames.map((f) => {
    const m = f.pos.length, out = new Uint8Array(m * 2);
    for (let i = 0; i < m; i++) { const d = (f.pos[i] - (i < prev.length ? prev[i] : 0)) & 65535; out[i] = d & 255; out[m + i] = d >> 8; }
    prev = f.pos;
    return { T: +f.T.toFixed(3), m: f.meta, p: enc(out) };
  });
  return { v: 1, ...info, r0: track.r0, n, statics: enc(st), frames };
}

export function decode(j) {
  const t = new Track(), n = j.n, st = dec(j.statics), strat = new Int16Array(n);
  for (let i = 0; i < n; i++) strat[i] = (st[2 * n + i] | (st[3 * n + i] << 8)) << 16 >> 16;
  t.r0 = j.r0; t.addStatics(0, st.slice(0, n), st.slice(n, 2 * n), strat);
  let prev = new Int16Array(0);
  for (const f of j.frames) {
    const u = dec(f.p), m = u.length / 2, pos = new Int16Array(m);
    for (let i = 0; i < m; i++) pos[i] = ((i < prev.length ? prev[i] : 0) + (u[i] | (u[m + i] << 8))) << 16 >> 16;
    prev = pos; t.push({ T: f.T, pos, meta: f.m });
  }
  return t;
}
