// What becomes of the limestone under each setting of chapter 3's experiment,
// over several seeds. Slow (about 40 s per run); not part of tests/run.js.
//   node tests/collision.mjs [seeds]        e.g. node tests/collision.mjs 1,2,3
import { fork } from 'child_process'; import os from 'os'; import { fileURLToPath } from 'url';
import { createSim } from '../js/dem/physics.js';
const J = (v) => Math.round(100 * Math.pow(40, v / 100));      // the join slider, as in ch3.js
const CASES = {
  'default (A)': [{}, 'up'], 'little sand': [{ sed: 6 }, 'up'], 'much sand': [{ sed: 20 }, 'up'], 'weak join': [{ bCap: J(0) }, 'up early cut'],
  'very strong join': [{ bCap: J(100) }, 'gone'], 'no splay': [{ splay: 0 }, 'deep'], 'no overturning': [{ roll: 0 }, 'up upright'], 'stuck volcano (B)': [{ stopAt: 110, splay: 0 }, 'jam'], 'no volcano': [{ seamount: 0 }, 'none'],
};
function judge(s, want) {
  const q = s.stats(), c = q.cap, e = q.ev, up = c.n && c.frac > 0.95 && q.cover < 22;
  const r = { up: up && Math.abs(Math.abs(c.turn) - 180) < 25 && e.cut > 120, 'up early cut': up && e.cut < 100, 'up upright': up && Math.abs(c.turn) < 25, gone: !c.n || c.frac < 0.5, deep: c.n && q.cover > 40 && Math.abs(c.turn) < 25,
    jam: c.n && c.frac > 0.95 && q.smX > 60 && Math.abs(c.turn) < 25, none: !c.n }[want];
  return [!!r, c.n ? `cut T${e.cut?.toFixed(0)}, end cover ${q.cover.toFixed(0)}, turn ${c.turn.toFixed(0)}, ${(c.frac * 100).toFixed(0)} % left` : 'no limestone'];
}
if (process.argv[2] === 'job') {
  process.on('message', ([name, seed]) => { const s = createSim(CASES[name][0], seed); while (s.travel < 520) s.step(400); process.send([name, seed, ...judge(s, CASES[name][1])]); });
} else {
  const seeds = (process.argv[2] || '1').split(',').map(Number), jobs = seeds.flatMap((d) => Object.keys(CASES).map((n) => [n, d])); let bad = 0, left = jobs.length;
  for (let i = 0; i < Math.min(os.cpus().length, 8); i++) {
    const w = fork(fileURLToPath(import.meta.url), ['job']), next = () => { const j = jobs.shift(); j ? w.send(j) : w.disconnect(); };
    w.on('message', ([n, d, good, txt]) => { console.log(`${good ? 'ok  ' : 'FAIL'} ${n}, seed ${d}: want "${CASES[n][1]}"; ${txt}`); if (!good) bad++; if (!--left) { console.log(bad ? bad + ' failed' : 'all as expected'); process.exitCode = bad ? 1 : 0; } next(); }); next();
  }
}
