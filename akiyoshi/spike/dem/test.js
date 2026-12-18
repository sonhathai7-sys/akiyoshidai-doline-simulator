#!/usr/bin/env node
// Headless harness for the DEM accretion spike.
//   node test.js run '<json params>' <seed> <travel> [snap.json]  physics in Node (same source as index.html)
//   node test.js sweep <name> <jobs.json>                          parallel sweep (2 procs), writes results/<name>.json
//   node test.js shot <snap.json> <out.png> [title]                render a Node snapshot in headless Chrome
//   node test.js browser                                           smoke test page (sync + worker) + screenshot
//   node test.js perf [r0list]                                     steps/s vs particle count in Chrome (sync + worker)
//   node test.js multi '<json params>' <seed> <t1,t2,..> <prefix>   one Node run, snapshot JSON at each plate-travel value
//   VIEW=x0,x1,y0,y1 node test.js shots <out.png> <snap.json> <title> [<snap.json> <title> ...]   stacked screenshots
//   node test.js ui                                                 iPad-sized (1180x820) worker-mode UI screenshot
const fs = require('fs'), path = require('path'), cp = require('child_process');
const DIR = __dirname;
const HTML = path.join(DIR, 'index.html');
const SHOTS = path.join(DIR, 'shots');
const RES = path.join(DIR, 'results');

function loadSim() {
  const html = fs.readFileSync(HTML, 'utf8');
  const m = html.match(/<script id="physics-src" type="text\/plain">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('physics source not found');
  return new Function(m[1] + '\nreturn createSim;')();
}

function runNode(params, seed, travelTarget, snapOut, every) {
  const createSim = loadSim();
  const sim = createSim();
  const t0 = Date.now();
  let st = sim.reset(params, seed);
  const settleMs = Date.now() - t0;
  const hist = [];
  const chunk = 500;
  let maxMeanUp = -1e9, maxP90 = -1e9, maxOver = 0, maxOverCoh = 0, maxTilt = 0, maxExhum = 0, maxInWedgeUp = -1e9;
  every = every || 20;
  let nextRec = 0;
  const tRun0 = Date.now();
  while (st.travel < travelTarget) {
    sim.step(chunk);
    if (sim.stats && (st.travel >= nextRec || true)) {
      // cheap check of travel via stats only every few chunks
    }
    st = sim.stats();
    if (st.travel >= nextRec) {
      hist.push({ travel: st.travel, det: st.lsDetachedFrac, up: st.lsMeanUplift, upMax: st.lsMaxUplift, p90: st.lsP90Uplift,
        over: st.overturnFrac, overCoh: st.overturnFracCoherent, coh: st.coherentPairFrac, tilt: st.capTiltDeg, inW: st.lsInWedgeFrac, exh: st.lsMeanExhum, bsY: st.backstopUplift, lsSub: st.lsSubductedFrac, basSub: st.basaltSubductedFrac, lsX: st.lsMeanX, broken: st.brokenBonds, maxTop: Math.max(...st.profile.filter(v => v !== null)) });
      nextRec += every;
    }
    if (st.lsMeanUplift !== null) { maxMeanUp = Math.max(maxMeanUp, st.lsMeanUplift); maxP90 = Math.max(maxP90, st.lsP90Uplift); }
    maxOver = Math.max(maxOver, st.overturnFrac);
    if (st.coherentPairFrac >= 0.3) maxOverCoh = Math.max(maxOverCoh, st.overturnFracCoherent);
    maxTilt = Math.max(maxTilt, st.capTiltDeg || 0);
    if (st.lsMeanExhum !== null) maxExhum = Math.max(maxExhum, st.lsMeanExhum);
    if (!isFinite(st.lsMeanUplift === null ? 0 : st.lsMeanUplift)) break;
  }
  const runMs = Date.now() - tRun0;
  const out = { params, seed, travel: st.travel, settleMs, runMs, nodeStepsPerSec: Math.round(st.steps / (runMs / 1000)), final: st, maxMeanUp, maxP90, maxOver, maxOverCoh, maxTilt, maxExhum, hist };
  if (snapOut) {
    const s = sim.snapshot(true);
    fs.writeFileSync(snapOut, JSON.stringify({ geom: sim.geometry(), bsY: s.bsY, n: s.n, pos: Array.from(s.pos, v => Math.round(v * 100) / 100), col: Array.from(s.col), rad: Array.from(s.rad, v => Math.round(v * 1000) / 1000), stats: st }));
  }
  return out;
}

async function withBrowser(fn) {
  const { chromium } = require('playwright');
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try { return await fn(b); } finally { await b.close(); }
}
async function openPage(b, query, vp) {
  const p = await b.newPage({ viewport: vp || { width: 1366, height: 560 } });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  p.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  await p.goto('file://' + HTML + (query || ''));
  await p.waitForFunction(() => window.__sim && window.__sim.stats && window.__sim.stats() && window.__sim.stats().particles > 0, null, { timeout: 120000 });
  return p;
}

async function main() {
  const cmd = process.argv[2];
  if (cmd === 'run') {
    const params = JSON.parse(process.argv[3] || '{}');
    const seed = +(process.argv[4] || 1), travel = +(process.argv[5] || 100);
    const out = runNode(params, seed, travel, process.argv[6]);
    const f = out.final; delete f.profile;
    console.log(JSON.stringify({ ...out, hist: undefined, final: f }));
    console.log('hist', JSON.stringify(out.hist));
  } else if (cmd === 'job') { // internal: run one job from a sweep file
    const job = JSON.parse(process.argv[3]);
    const out = runNode(job.params, job.seed, job.travel, job.snap, job.every);
    delete out.final.profile;
    process.stdout.write('RESULT ' + JSON.stringify({ id: job.id, ...out }) + '\n');
  } else if (cmd === 'sweep') {
    const name = process.argv[3], jobs = JSON.parse(fs.readFileSync(process.argv[4], 'utf8'));
    fs.mkdirSync(RES, { recursive: true });
    const outFile = path.join(RES, name + '.json');
    const results = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : [];
    const done = new Set(results.map(r => r.id));
    const queue = jobs.filter(j => !done.has(j.id));
    const par = +(process.env.PAR || 2);
    let active = 0;
    await new Promise(resolve => {
      const next = () => {
        if (!queue.length && !active) return resolve();
        while (active < par && queue.length) {
          const job = queue.shift(); active++;
          const t0 = Date.now();
          cp.execFile(process.execPath, [__filename, 'job', JSON.stringify(job)], { maxBuffer: 64e6 }, (err, so, se) => {
            active--;
            const line = (so || '').split('\n').find(l => l.startsWith('RESULT '));
            if (line) { const r = JSON.parse(line.slice(7)); results.push(r); fs.writeFileSync(outFile, JSON.stringify(results));
              const f = r.final; console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${job.id} det=${f.lsDetachedFrac} inW=${f.lsInWedgeFrac} up=${f.lsMeanUplift}/${f.lsMaxUplift} maxUp=${r.maxMeanUp.toFixed(2)} exh=${r.maxExhum} maxOverCoh=${r.maxOverCoh} maxTilt=${r.maxTilt} lsSub=${f.lsSubductedFrac} basSub=${f.basaltSubductedFrac} sps=${r.nodeStepsPerSec}`); }
            else console.log('FAIL', job.id, err && err.message, (se || '').slice(0, 500));
            next();
          });
        }
      };
      next();
    });
  } else if (cmd === 'shot') {
    const snap = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
    snap.title = process.argv[5] || '';
    await withBrowser(async b => {
      const p = await openPage(b, '?sync=1&r0=2', { width: 1400, height: 420 });
      await p.evaluate(s => window.__sim.drawExternal(s), snap);
      await p.locator('#stage').screenshot({ path: process.argv[4] });
    });
    console.log('wrote', process.argv[4]);
  } else if (cmd === 'browser') {
    fs.mkdirSync(SHOTS, { recursive: true });
    await withBrowser(async b => {
      // sync mode: hooks usable headless
      const p = await openPage(b, '?sync=1');
      const s0 = await p.evaluate(() => window.__sim.stats());
      const t0 = Date.now();
      const s1 = await p.evaluate(() => window.__sim.step(2000));
      const ms = Date.now() - t0;
      await p.evaluate(() => window.__sim.draw());
      console.log('SYNC init', JSON.stringify({ particles: s0.particles, settleMs: s0.settleMs, settleSteps: s0.settleSteps, dt: s0.dt }));
      console.log('SYNC after 2000 steps', ms, 'ms', JSON.stringify({ sps: s1.stepsPerSec, travel: s1.travel, broken: s1.brokenBonds }));
      await p.close();
      // worker mode: run with the real rAF loop for a few seconds
      const q = await openPage(b, '?autoplay=1');
      await q.waitForTimeout(8000);
      const pw = await q.evaluate(() => ({ perf: window.__sim.perf(), st: window.__sim.stats() }));
      console.log('WORKER', JSON.stringify({ perf: pw.perf, travel: pw.st.travel, sps: pw.st.stepsPerSec }));
      await q.close();
    });
  } else if (cmd === 'perf') {
    const r0s = (process.argv[3] || '1.3,1.1,1.0,0.9,0.8,0.7').split(',').map(Number);
    await withBrowser(async b => {
      for (const r0 of r0s) {
        const p = await openPage(b, '?sync=1&r0=' + r0);
        await p.evaluate(() => window.__sim.step(300));
        const res = await p.evaluate(() => { const t0 = performance.now(); window.__sim.step(1500); const ms = performance.now() - t0; const st = window.__sim.stats(); return { ms, n: st.particles, sps: 1500 / (ms / 1000) }; });
        // draw cost
        const dr = await p.evaluate(() => { const t0 = performance.now(); for (let i = 0; i < 20; i++) window.__sim.draw(); return (performance.now() - t0) / 20; });
        await p.close();
        const q = await openPage(b, '?autoplay=1&r0=' + r0);
        await q.waitForTimeout(7000);
        const w = await q.evaluate(() => ({ perf: window.__sim.perf(), st: window.__sim.stats() }));
        await q.close();
        console.log(JSON.stringify({ r0, particles: res.n, syncStepsPerSec: Math.round(res.sps), msPerStep: +(res.ms / 1500).toFixed(3), drawMs: +dr.toFixed(2), worker: { substeps: w.perf.substeps, fps: Math.round(w.perf.fps), batchMs: +w.perf.lastBatchMs.toFixed(1), stepsPerSec: w.st.stepsPerSec } }));
      }
    });
  } else if (cmd === 'multi') {
    const sim = loadSim()(); const P = JSON.parse(process.argv[3]); const ats = process.argv[5].split(',').map(Number); const prefix = process.argv[6];
    sim.reset(P, +process.argv[4]); const t0 = Date.now();
    for (const T of ats) {
      while (sim.stats().travel < T) sim.step(500);
      const st = sim.stats(); const s = sim.snapshot(true);
      fs.writeFileSync(prefix + '_' + T + '.json', JSON.stringify({ geom: sim.geometry(), bsY: s.bsY, n: s.n, pos: Array.from(s.pos, v => Math.round(v * 100) / 100), col: Array.from(s.col), rad: Array.from(s.rad, v => Math.round(v * 1000) / 1000), stats: st }));
      delete st.profile; console.log(T, ((Date.now() - t0) / 1000).toFixed(0) + 's', JSON.stringify(st));
    }
  } else if (cmd === 'shots') {
    const a = process.argv.slice(3); const out = a[0]; const items = []; for (let i = 1; i < a.length; i += 2) items.push([a[i], a[i + 1] || '']);
    await withBrowser(async b => {
      const p = await openPage(b, '?sync=1&r0=2', { width: 1400, height: 380 });
      const bufs = [];
      for (const [f, title] of items) {
        const snap = JSON.parse(fs.readFileSync(f, 'utf8')); snap.title = title;
        if (process.env.VIEW) snap.view = process.env.VIEW.split(',').map(Number);
        await p.evaluate(s => window.__sim.drawExternal(s), snap); bufs.push(await p.locator('#stage').screenshot());
      }
      const p2 = await b.newPage({ viewport: { width: 1400, height: 380 * bufs.length } });
      await p2.setContent('<body style="margin:0">' + bufs.map(x => '<img style="display:block" src="data:image/png;base64,' + x.toString('base64') + '">').join('') + '</body>');
      await p2.screenshot({ path: out, fullPage: true });
    });
    console.log('wrote', out);
  } else if (cmd === 'ui') {
    fs.mkdirSync(SHOTS, { recursive: true });
    await withBrowser(async b => {
      const p = await openPage(b, '?preset=akiyoshi&autoplay=1', { width: 1180, height: 820 });
      await p.waitForTimeout(25000);
      const st = await p.evaluate(() => ({ perf: window.__sim.perf(), s: window.__sim.stats() }));
      console.log(JSON.stringify({ perf: st.perf, travel: st.s.travel, particles: st.s.particles, sps: st.s.stepsPerSec }));
      await p.screenshot({ path: path.join(SHOTS, '06_ui_worker_mode_1180x820.png') });
    });
  } else {
    console.log('see header for usage');
  }
}
main().catch(e => { console.error(e); process.exit(1); });
