// Module worker around Runner. Messages in: {type:'init', id, params, seed},
// {type:'until', id, to}. Out: {type:'frames', id, statics, frames, speed}.
import { Runner } from './run.js';

let run = null, id = 0, target = 0, busy = false;
const chan = new MessageChannel();
chan.port1.onmessage = () => { busy = false; pump(); };

function pump() {
  if (busy || !run || run.sim.travel >= target) return;
  const out = [], t0 = performance.now(), T0 = run.sim.travel;
  run.advance(target, (f) => out.push(f), 60);
  const dt = (performance.now() - t0) / 1000;
  const st = run.statics(), move = out.map((f) => f.pos.buffer);
  if (st) move.push(st.mat.buffer, st.rad.buffer, st.strat.buffer);
  postMessage({ type: 'frames', id, statics: st, frames: out, speed: dt > 0.01 ? (run.sim.travel - T0) / dt : 0 }, move);
  busy = true; chan.port2.postMessage(0);
}

onmessage = (e) => {
  const d = e.data;
  if (d.type === 'init') { id = d.id; run = null; target = 0; run = new Runner(d.params, d.seed); target = Math.max(target, 0.01); pump(); }
  else if (d.type === 'until' && d.id === id) { if (d.to > target) target = d.to; pump(); }
};
