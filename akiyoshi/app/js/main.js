// Boot, state and the frame loop of Mine-Akiyoshidai Deep Time.

import * as I from './i18n.js';
import { Clock, RATES, beatForAge } from './timeline.js';
import { createRenderer } from './section2d/render.js';
import { createUI } from './ui.js';
import { CHAPTERS } from './chapters/index.js';

const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const LS_KEY = 'akiyoshi-deeptime.lang';

const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
};

const app = {
  I, reduced: RM, chapters: CHAPTERS, clock: new Clock(), chapter: null,
  time: 0, cam: null, layout: null, layoutDirty: true, touched: false, errors: [],
  ctrlsEl: $('ctrls'),
};

// ---------------- actions (used by ui.js and the test harness) ----------------
app.touch = () => { if (!app.touched) { app.touched = true; document.body.classList.add('touched'); app.layoutDirty = true; } };

app.setLang = (l) => {
  if (!I.LANGS.includes(l)) return;
  I.setLang(l); store.set(LS_KEY, l);
  app.ui.applyText(); app.layoutDirty = true;
};

app.goChapter = (id, mode) => {
  const ch = CHAPTERS.find((c) => c.id === id && !c.soon);
  if (!ch) return;
  app.chapter = ch;
  app.clock.load(ch, mode || app.clock.mode);
  app.clock.playing = true;
  ch.enter(app);
  app.cam = null;                       // snap the camera
  $('inset').hidden = !ch.inset;
  app.ui.applyText();
  app.ui.syncMode();
  app.ui.caption(null);
  app.layoutDirty = true;
  try { history.replaceState(null, '', '#ch' + id + (app.clock.mode === 'explore' ? '-explore' : '')); } catch (e) { /* sandboxed */ }
};

app.setMode = (m) => {
  if (m === app.clock.mode) return;
  const c = app.clock, ch = app.chapter;
  if (m === 'explore') { c.mode = 'explore'; c.age = c.info().age; }
  else { c.mode = 'story'; c.reset(); c.playing = true; }
  ch.setMode && ch.setMode(app, m);
  app.buildControls();
  app.ui.caption(null);
  app.ui.syncMode(); app.ui.syncTransport();
  try { history.replaceState(null, '', '#ch' + ch.id + (m === 'explore' ? '-explore' : '')); } catch (e) { /* sandboxed */ }
};

app.togglePlay = () => {
  const c = app.clock, info = c.info();
  if (!c.playing && info.ended) c.reset();          // play at the end starts again
  c.playing = !c.playing;
  app.ui.syncTransport();
};
app.setRate = (i) => { app.clock.rateI = clamp(i, 0, RATES.length - 1); app.ui.syncTransport(); };
app.step = () => { const c = app.clock; c.playing = false; c.step(); app.ui.syncTransport(); };
app.restart = () => { const c = app.clock; c.reset(); c.playing = true; app.chapter.enter(app, true); app.ui.caption(null); app.ui.syncTransport(); };
app.gotoBeat = (i) => {
  const c = app.clock;
  if (c.mode !== 'story') return;
  c.gotoBeat(i); c.playing = true; app.ui.syncTransport();
};
app.nextBeat = () => {
  const c = app.clock; if (c.mode !== 'story') return;
  const info = c.info();
  if (info.beat >= app.chapter.beats.length - 1) { c.tau = c.story.total; c.age = app.chapter.end; c.playing = false; app.ui.syncTransport(); return; }
  app.gotoBeat(info.beat + 1);
};
app.prevBeat = () => {
  const c = app.clock; if (c.mode !== 'story') return;
  const info = c.info();
  if (info.ended) return app.gotoBeat(app.chapter.beats.length - 1);
  app.gotoBeat(info.p > 0.15 ? info.beat : info.beat - 1);
};
app.nextChapter = () => CHAPTERS.find((c) => c.id === app.chapter.id + 1) || null;
app.buildControls = () => {
  const el = app.ctrlsEl; el.textContent = '';
  if (app.clock.mode === 'explore' && app.chapter.buildControls) app.chapter.buildControls(app, el);
  app.layoutDirty = true;
};

// ---------------- layout ----------------
// Where the section may be drawn: below the header and clock, above the
// caption and the dock. Measured from the DOM, eased so nothing jumps.
function measure() {
  const W = innerWidth, H = innerHeight;
  const r = (id) => { const e = $(id); if (!e || e.hidden || e.offsetParent === null) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
  const hd = r('hd'), ck = r('clock'), dock = r('dock'), inset = r('inset');
  const dockTop = dock ? dock.y : H - 120;
  document.documentElement.style.setProperty('--dockH', Math.round(H - dockTop) + 'px');
  // inset map: under the clock on the right
  const insetW = Math.round(clamp(W * 0.24, 220, 300));
  document.documentElement.style.setProperty('--insetW', insetW + 'px');
  document.documentElement.style.setProperty('--insetTop', Math.round((ck ? ck.y + ck.h : 160) + 10) + 'px');
  const capFont = W <= 820 ? 18 : 21;
  const capReserve = 3 * capFont * 1.4 + 18;
  // on tall screens the inset map gets its own room in the sky
  const insetBottom = inset && H > W ? inset.y + inset.h : 0;
  const topUI = Math.max(hd ? hd.y + hd.h : 0, ck ? ck.y + ck.h : 0, insetBottom) + 14;
  const zoneB = dockTop - capReserve;
  const R = Math.max(120, zoneB - topUI);
  const wf = (app.chapter && app.chapter.waterFrac) || 0.45;   // share of height for the water band
  const A = Math.min((wf * R) / 7000, 0.036);       // px per m of water
  const B = Math.min(((1 - wf) * R) / 125, 2.3 * (1 - wf) / 0.55);   // px per km of rock
  // spare height (tall screens): a little more sky, the rest to the mantle below
  const extra = Math.max(0, R - (7000 * A + 125 * B));
  const seaY = topUI + extra * 0.42;
  const avoid = [hd, ck, dock].filter(Boolean);
  if (inset) avoid.push(inset);
  return { W, H, seaY, zoneB, A, B, avoid, dockTop };
}

function ease(cur, tgt, k) {
  if (!cur) return { ...tgt };
  const o = { ...tgt };
  for (const key of ['seaY', 'zoneB', 'A', 'B']) o[key] = cur[key] + (tgt[key] - cur[key]) * k;
  return o;
}

// ---------------- frame loop ----------------
let renderer, last = performance.now(), dprNow = 0, sizeNow = '';
// Resolution cap: lowered (2 -> 1.5 -> 1) if frames stay slow, never raised again.
let dprCap = 2, slowT = 0, frameAvg = 16;
function watchSpeed(dtMs) {
  frameAvg += (dtMs - frameAvg) * 0.05; app.frameAvg = frameAvg;
  if (frameAvg > 30 && dprCap > 1 && (window.devicePixelRatio || 1) > 1) {
    slowT += dtMs;
    if (slowT > 2500) { dprCap = dprCap > 1.5 ? 1.5 : 1; slowT = 0; frameAvg = 16; app.dprCap = dprCap; }
  } else slowT = 0;
}
function resize() {
  const d = Math.min(dprCap, window.devicePixelRatio || 1), W = innerWidth, H = innerHeight;
  const key = W + 'x' + H + '@' + d;
  if (key === sizeNow) return;
  sizeNow = key; dprNow = d;
  renderer.resize(W, H, d);
  app.layoutDirty = true; app.layout = null;
}

let measureT = 0, lastBeat = -1, lastExploreBeat = -1;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
  if (!document.hidden && dt > 0) watchSpeed(dt * 1000);
  try {
    resize();
    app.time += dt;
    const c = app.clock, ch = app.chapter;
    const endedNow = c.tick(dt);
    if (endedNow) app.ui.syncTransport();
    const info = c.info();
    ch.update && ch.update(app, info, dt);

    // layout (re-measure a few times a second, or when told to)
    measureT -= dt;
    if (app.layoutDirty || measureT <= 0) {
      const tgt = measure();
      app.layout = ease(app.layout, tgt, app.layout && !app.layoutDirty ? 0.35 : 1);
      app.layout.avoid = tgt.avoid; app.layout.W = tgt.W; app.layout.H = tgt.H;
      app.layoutDirty = false; measureT = 0.25;
    }
    const Ly = app.layout;

    // camera: the chapter asks for a world range; ease toward it
    const want = ch.camera(app, info);
    // on tall screens show a narrower strip, so shapes keep their proportions;
    // the chapter's anchor point keeps its place on screen (fit: true keeps it all)
    const aspect = want.fit ? 1 : clamp((Ly.W / Ly.H) / 1.44, 0.62, 1);
    const span0 = Math.max(200, want.to - want.from), span = span0 * aspect;
    const anchor = want.anchor ?? (want.from + want.to) / 2;
    const from = anchor - ((anchor - want.from) / span0) * span;
    const tw = { wc: from + span / 2, span };
    if (!app.cam || app.reduced) app.cam = tw;
    else { const k = 1 - Math.exp(-dt * 2.2); app.cam.wc += (tw.wc - app.cam.wc) * k; app.cam.span += (tw.span - app.cam.span) * k; }
    const kmPerPx = app.cam.span / Ly.W, wc = app.cam.wc, W = Ly.W;
    const V = {
      W, H: Ly.H, seaY: Ly.seaY, zoneB: Ly.zoneB, A: Ly.A, B: Ly.B, kmPerPx, wc,
      x: (w) => W / 2 - (w - wc) / kmPerPx,
      w: (x) => wc - (x - W / 2) * kmPerPx,
      safe: { l: 10, t: 8, r: W - 10, b: Ly.zoneB + 6 },
      avoid: Ly.avoid,
    };
    if (ch.draw) {
      // a chapter with its own picture (phase 2: DEM sandbox, 3D) draws into the same canvas
      ch.draw(app, info, V, renderer.ctx, dprNow);
    } else {
      const S = ch.scene(app, info, V);
      S.time = app.time; S.reduced = app.reduced;
      // vertical exaggeration, for the scale bar
      const veSea = Math.round(kmPerPx * 1000 * V.A), veRock = Math.max(1, Math.round(kmPerPx * V.B));
      S.scaleText = I.t('lbl.scale', { n: veSea, v: veRock });
      renderer.frame(V, S);
    }
    if (ch.inset && ch.drawInset) ch.drawInset(app, info);

    // captions
    if (c.mode === 'story') {
      if (info.ended) app.ui.caption(null);
      else app.ui.caption(ch.beats[info.beat].key);
      lastExploreBeat = -1;
    } else if (ch.exploreCaption) {
      const k = ch.exploreCaption(app, info);
      if (k !== lastExploreBeat) { if (k) app.ui.caption(k, 8); lastExploreBeat = k; }
    } else {
      const b = beatForAge(ch.beats, info.age);
      if (b !== lastExploreBeat) { if (lastExploreBeat !== -1 || app.touched) app.ui.caption(ch.beats[b].key, 7); lastExploreBeat = b; }
    }
    if (info.beat !== lastBeat) { lastBeat = info.beat; }
    app.ui.sync(info);
    ch.syncControls && c.mode === 'explore' && ch.syncControls(app, info);
  } catch (e) {
    if (app.errors.length < 5) { app.errors.push(String(e && e.stack || e)); console.error(e); }
  }
}

// ---------------- boot ----------------
async function boot() {
  await I.loadAll();
  const qs = new URLSearchParams(location.search);
  const saved = store.get(LS_KEY);
  I.setLang(qs.get('lang') || saved || 'ja');
  renderer = createRenderer($('cv'));
  app.renderer = renderer;
  app.ui = createUI(app);
  const m = /^#ch(\d)(-explore)?/.exec(location.hash || '');
  const startCh = +(qs.get('ch') || (m && m[1]) || 1);
  const startMode = qs.get('mode') || (m && m[2] ? 'explore' : 'story');
  app.clock.mode = startMode === 'explore' ? 'explore' : 'story';
  app.goChapter(CHAPTERS.some((c) => c.id === startCh && !c.soon) ? startCh : 1, app.clock.mode);
  ['pointerdown', 'keydown'].forEach((ev) => addEventListener(ev, () => app.touch(), { once: true, passive: true }));
  addEventListener('resize', () => { app.layoutDirty = true; });
  // no pinch-zoom or double-tap zoom on the stage (iPad)
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  $('cv').addEventListener('contextmenu', (e) => e.preventDefault());
  document.body.classList.remove('loading');
  requestAnimationFrame(frame);
  app.ready = true;
}

window.__app = app;
boot().catch((e) => { app.errors.push(String(e && e.stack || e)); console.error(e); });
