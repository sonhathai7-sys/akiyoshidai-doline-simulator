// Chapter 1 (380 -> 340 Ma): an oceanic plate is born at the ridge, cools,
// thickens and sinks; a hotspot builds a seamount whose summit reaches the
// surface; a reef settles on it.
//
// Computed: sea-floor depth and plate thickness from plate age (cooling.js),
// the swell over the hotspot, the seamount's growth (cube root of erupted
// volume) and its planing at sea level (world.js). Drawn: shapes and organisms.

import * as Wd from '../section2d/world.js';

const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

const ch1 = {
  id: 1, start: 380, end: 340, exploreRate: 2, aboutKey: 'about.ch1', inset: false,
  beats: [
    { key: 'ch1.b1', at: 380, to: 370, secs: 11, hold: 3 },
    { key: 'ch1.b2', at: 370, to: 350, secs: 12, hold: 1 },
    { key: 'ch1.b3', at: 350, to: 345, secs: 10, hold: 1.5 },
    { key: 'ch1.b4', at: 345, to: 340, secs: 10, hold: 0.5 },
    { key: 'ch1.b5', at: 340, to: 340, secs: 10, hold: 10 },
  ],
  probeAge: 30,          // explore: plate age at the probe, Myr
  PROBE_MAX: 100,

  enter() { /* keep the visitor's probe between visits */ },

  buildControls(app, el) {
    const { t } = app.I;
    const lab = document.createElement('label'); lab.className = 'ctl';
    const s = document.createElement('span'); s.textContent = t('ch1.ctrl.age');
    const r = document.createElement('input'); r.type = 'range'; r.min = 0; r.max = this.PROBE_MAX; r.step = 1; r.value = this.probeAge;
    r.setAttribute('aria-label', t('ch1.ctrl.age')); r.id = 'c1Age';
    const v = document.createElement('span'); v.className = 'val'; v.id = 'c1AgeV';
    r.oninput = () => { app.touch(); this.probeAge = +r.value; v.textContent = app.I.spanPhrase(this.probeAge); };
    v.textContent = app.I.spanPhrase(this.probeAge);
    lab.append(s, r, v); el.appendChild(lab);
  },

  // Readouts follow the probe in explore mode and the Akiyoshi parcel in story mode.
  probe(app, info) {
    if (app.clock.mode === 'explore') { const w = this.probeAge * Wd.U; return { w, age: this.probeAge }; }
    const age = Wd.T_BIRTH - info.age; return { w: Wd.parcelW(info.age), age };
  },

  camera(app, info) {
    const T = info.age, wp = Wd.parcelW(T);
    if (app.clock.mode === 'explore') {
      const far = Math.max(2500, this.probeAge * Wd.U + 600, wp + 700);
      return { from: -0.14 * far, to: far, fit: true };
    }
    switch (info.beat) {
      case 0: return { from: -550, to: 1500, anchor: 0 };
      case 1: return { from: -450, to: 2700, anchor: 0 };
      case 2: return { from: 250, to: 2650, anchor: Wd.W_HOT };
      case 3: return { from: 900, to: 2650, anchor: wp };
      default: return { from: 1250, to: 2700, anchor: wp };
    }
  },

  scene(app, info) {
    const T = info.age, story = app.clock.mode === 'story', b = story ? info.beat : -1, { t, num } = app.I;
    const S = {
      drift: Wd.U * (Wd.T_BIRTH - T),
      hotspot: { w: Wd.W_HOT, on: 1 },
      chert: 0.35,
      warm: 0.8,
      seamounts: [],
      labels: {},
      upwell: true,
    };
    const sm = Wd.seamountAt(T);
    if (sm) {
      const reefOn = T <= Wd.T_REEF + 1e-6;
      const born = reefOn ? (story && b === 4 ? smooth(0.05, 0.4, info.p) : 1) : 0;
      S.seamounts.push({ ...sm, reef: reefOn ? { thick: 0, alive: true, born } : null });
    }
    // probe / parcel marker
    const P = this.probe(app, info);
    const showProbe = !story || T > Wd.T_ERUPT + 0.01;
    if (showProbe) {
      const depth = Wd.floorDepth(P.w), L = Wd.plateThick(P.w);
      S.probe = { w: P.w, text: { depth: num(depth, 100) + ' m', thick: num(L) + ' km' } };
    }
    // labels by beat (explore: the main ones)
    const L = S.labels;
    const on = (k, cond) => { if (cond) L[k] = t('lbl.' + k); };
    on('ridge', b <= 1);
    on('mantle', b <= 1);
    on('sea', b === 0);
    on('plate', b <= 1 || b === -1);
    on('hotspot', b === 2 || b === 3 || (b === -1 && T <= Wd.T_ERUPT + 3));
    on('seamount', (b >= 2 || b === -1) && !!sm);
    on('reef', (b === 4 || b === -1) && T <= Wd.T_REEF + 1e-6);
    if (b === 4) { L.coral = t('lbl.coral'); L.fusulinid = t('lbl.fusulinid'); S.lens = true; }
    if (b === 1) S.motionArrow = { from: 300, to: 1500 };
    return S;
  },

  stats(app, info) {
    const { t, num } = app.I, P = this.probe(app, info);
    const depth = Wd.floorDepth(P.w), L = Wd.plateThick(P.w);
    return `${t('ch1.result.depth', { m: '<b>' + num(depth, 100) + '</b>' })}<br>${t('ch1.result.thick', { km: '<b>' + num(L) + '</b>' })}`;
  },
};

export default ch1;
