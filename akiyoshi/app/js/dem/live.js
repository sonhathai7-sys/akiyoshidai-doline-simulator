// The live experiment: owns the worker (or a main-thread runner) and a Track
// that grows as the physics computes ahead of the clock.
import { Track } from './track.js';

export class Live {
  constructor() { this.id = 0; this.track = null; this.ready = false; this.speed = 0; this.worker = null; this.inline = null; this.asked = 0; this.error = null; }

  start(params, seed = 1) {
    this.id++; this.track = new Track(); this.track.r0 = params.r0 || 1; this.ready = false; this.asked = 0; this.params = { ...params };
    if (!this.worker && !this.inline && typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        this.worker.onmessage = (e) => this.take(e.data);
        this.worker.onerror = (e) => { if (e.preventDefault) e.preventDefault(); this.fallBack(params, seed); };
      } catch (e) { this.worker = null; }
    }
    if (this.worker) this.worker.postMessage({ type: 'init', id: this.id, params, seed });
    else this.fallBack(params, seed);
  }

  // No module workers here: compute in short slices between frames.
  async fallBack(params, seed) {
    const id = this.id; if (this.worker) { this.worker.terminate(); this.worker = null; }
    const { Runner } = await import('./run.js');
    if (id !== this.id) return;
    this.inline = new Runner(params, seed); this.slice(0.01);
  }
  slice(to) {
    const out = []; this.inline.advance(to, (f) => out.push(f), 12);
    this.take({ type: 'frames', id: this.id, statics: this.inline.statics(), frames: out, speed: 0 });
  }

  take(d) {
    if (d.type !== 'frames' || d.id !== this.id) return;
    if (d.statics) this.track.addStatics(d.statics.from, d.statics.mat, d.statics.rad, d.statics.strat);
    for (const f of d.frames) this.track.push(f);
    if (d.speed) this.speed = this.speed ? this.speed * 0.8 + d.speed * 0.2 : d.speed;
    if (this.track.frames.length) this.ready = true;
  }

  /** Ask for the run up to plate travel `to`. */
  want(to) {
    if (this.inline) { if (this.track.head < to) this.slice(to); return; }
    if (this.worker && to > this.asked) { this.asked = to; this.worker.postMessage({ type: 'until', id: this.id, to }); }
  }
}
