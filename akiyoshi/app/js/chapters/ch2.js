// Chapter 2 (340 -> 260 Ma): the seamount rides the plate across Panthalassa,
// sinking with it; the reef on top grows upward and survives while it keeps
// pace. Near the equator it lives 80 Myr until it reaches the trench; on a
// Hawaii-like route into cooler water it drowns after about 30 Myr.
//
// Computed: subsidence of the summit (plate cooling + swell, world.js), sea
// temperature from latitude and the reef's growth-versus-sinking race
// (reef.js). Drawn: shapes, the map, the organisms. Routes are illustrative.

import * as Wd from '../section2d/world.js';
import { ROUTES, simulateReef, sampleReef, pathRoute, survival, sstAtLat } from '../section2d/reef.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const depthAt = (tau) => Wd.summitDepth(Wd.T_REEF - tau);
const simOf = (latAt) => simulateReef({ depthAt, latAt, tEnd: 80, dt: 0.05 });
const TAU_MIN = -10;   // the map path starts at the eruption (350 Ma)

const ch2 = {
  id: 2, start: 340, end: 260, exploreRate: 4, aboutKey: 'about.ch2', inset: true, waterFrac: 0.6,
  beats: [
    { key: 'ch2.b1', at: 340, to: 320, secs: 12, hold: 2.5 },
    { key: 'ch2.b2', at: 320, to: 300, secs: 10, hold: 1 },
    { key: 'ch2.b3', at: 300, to: 285, secs: 10, hold: 1 },
    { key: 'ch2.b4', at: 285, to: 270, secs: 10, hold: 1 },
    { key: 'ch2.b5', at: 270, to: 260, secs: 12, hold: 1 },
    { key: 'ch2.b6', at: 260, to: 260, secs: 10, hold: 10 },
  ],
  route: 'akiyoshi',
  custom: null,          // {base, path:[{tau, lat}]}
  sims: null,

  enter(app, restart) {
    if (!this.sims) this.sims = { akiyoshi: simOf(ROUTES.akiyoshi), hawaii: simOf(ROUTES.hawaii) };
    if (restart) return;
  },

  routeFn(name) {
    if (name === 'custom' && this.custom) return pathRoute(this.custom.path, ROUTES[this.custom.base]);
    return ROUTES[name] || ROUTES.akiyoshi;
  },
  activeRoute(app) { return app.clock.mode === 'story' ? 'akiyoshi' : this.route; },
  sim(name) { return name === 'custom' ? (this.sims.custom || this.sims.akiyoshi) : this.sims[name]; },

  setRoute(app, name) {
    const tau = Wd.T_REEF - app.clock.age;
    if (name === 'custom') {
      const prev = this.route === 'custom' ? null : this.route;
      if (prev || !this.custom) {
        const base = prev || 'akiyoshi';
        const lat = ROUTES[base](tau);
        this.custom = { base, path: [{ tau, lat }] };
      }
      this.sims.custom = simOf(this.routeFn('custom'));
    }
    this.route = name;
    this.syncCtl(app, true);
  },

  setLatitude(app, v) {
    const tau = Wd.T_REEF - app.clock.age;
    if (!this.custom) this.setRoute(app, 'custom');
    const cur = this.routeFn('custom')(tau);
    const sign = cur < 0 ? -1 : 1;
    const path = this.custom.path.filter((p) => p.tau < tau - 1e-6);
    path.push({ tau, lat: sign * v });
    this.custom.path = path;
    this.sims.custom = simOf(this.routeFn('custom'));
  },

  buildControls(app, el) {
    const { t } = app.I;
    const lab = document.createElement('div'); lab.className = 'ctl';
    const s = document.createElement('span'); s.textContent = t('ch2.ctrl.route');
    const g = document.createElement('div'); g.className = 'gr'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', t('ch2.ctrl.route'));
    for (const k of ['akiyoshi', 'hawaii', 'custom']) {
      const b = document.createElement('button'); b.textContent = t('ch2.route.' + k); b.dataset.route = k;
      b.onclick = () => { app.touch(); this.setRoute(app, k); };
      g.appendChild(b);
    }
    lab.append(s, g);
    const lat = document.createElement('label'); lat.className = 'ctl';
    const ls = document.createElement('span'); ls.textContent = t('ch2.ctrl.latitude');
    const r = document.createElement('input'); r.type = 'range'; r.min = 0; r.max = 45; r.step = 1; r.id = 'c2Lat';
    r.setAttribute('aria-label', t('ch2.ctrl.latitude'));
    const v = document.createElement('span'); v.className = 'val'; v.id = 'c2LatV';
    r.oninput = () => { app.touch(); if (this.route !== 'custom') this.setRoute(app, 'custom'); this.setLatitude(app, +r.value); v.textContent = r.value + '°'; };
    lat.append(ls, r, v);
    el.append(lab, lat);
    this.syncCtl(app, true);
  },

  syncCtl(app, force) {
    const g = document.querySelectorAll('#ctrls [data-route]');
    g.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.route === this.route)));
    const r = document.getElementById('c2Lat'), v = document.getElementById('c2LatV');
    if (!r) return;
    if (document.activeElement === r && !force) return;
    const tau = clamp(Wd.T_REEF - app.clock.age, 0, 80);
    const lat = Math.round(Math.abs(this.routeFn(this.route)(tau)));
    if (r.value !== String(lat)) r.value = lat;
    v.textContent = lat + '°';
  },
  syncControls(app) { this.syncCtl(app, false); },

  state(app, info) {
    const tau = clamp(Wd.T_REEF - info.age, 0, 80);
    const name = this.activeRoute(app);
    return { tau, name, r: sampleReef(this.sim(name), tau), sim: this.sim(name) };
  },

  camera(app, info) {
    const T = info.age, wp = Wd.parcelW(T);
    const nearTrench = Wd.W_TRENCH + 950;
    if (app.clock.mode === 'explore') {
      const f = smooth(276, 262, T);
      return { from: wp - 1000 - 200 * f, to: Math.max(wp + 1400, wp + 1400 + (nearTrench - wp - 1400) * f), anchor: wp };
    }
    switch (info.beat) {
      case 0: return { from: wp - 2300 + 1300 * smooth(0.3, 1, info.p), to: wp + 2200 - 800 * smooth(0.3, 1, info.p), anchor: wp };
      case 5: return { from: wp - 1100, to: nearTrench, anchor: wp };
      case 4: { const f = smooth(0.4, 1, info.p); return { from: wp - 1000 - 100 * f, to: wp + 1400 + (nearTrench - wp - 1400) * f, anchor: wp }; }
      default: return { from: wp - 1000, to: wp + 1400, anchor: wp };
    }
  },

  scene(app, info) {
    const T = info.age, story = app.clock.mode === 'story', b = story ? info.beat : -1, { t } = app.I;
    const st = this.state(app, info);
    const sm = Wd.seamountAt(T);
    const S = {
      drift: Wd.U * (Wd.T_BIRTH - T),
      hotspot: { w: Wd.W_HOT, on: 1 },
      chert: 1,
      warm: clamp((sstAtLat(st.r.lat) - 22) / 6, 0, 1),
      trench: true,
      seamounts: [],
      labels: {},
      arrows: null,
    };
    S.seamounts.push({ ...sm, reef: { thick: st.r.thick, top: st.r.top, alive: st.r.alive, born: 1 } });
    // Hawaii-type comparison, drawn as a ghost in another plane (story beats 5-6)
    if (b >= 4) {
      const rh = sampleReef(this.sims.hawaii, st.tau);
      // behind the main seamount, on the ridge side; same plate history, so same depth
      const off = 270, gw = sm.w - off;
      const a = b === 4 ? smooth(0.02, 0.25, info.p) : 1;
      S.seamounts.push({ ...sm, R: sm.R * 0.8, w: gw, floor: (w) => Wd.floorDepth(w + off), ghost: true, alpha: 0.8 * a, label: t('ch2.route.hawaii'), reef: { thick: rh.thick, alive: rh.alive, born: 1 } });
    }
    const L = S.labels, on = (k, cond) => { if (cond) L[k] = t('lbl.' + k); };
    on('panthalassa', b === 0);
    on('plate', b === 0 || b === 1);
    on('seamount', b === 0 || b === 1 || b === -1);
    on('reef', st.r.alive && (b === 0 || b === 2 || b === 3 || b === -1));
    on('limestone', b === 2 || b === 5 || b === -1);
    on('drowned', !st.r.alive);
    on('trench', b === 5 || b === 4 || b === -1);
    on('continent', b === 5 || b === -1);
    on('accretion', b === 5);
    on('chert', b === 5);
    if (b === 1) S.arrows = { sink: true };
    if (b === 2 || (b === -1 && st.r.alive)) S.arrows = { grow: true, sink: true };
    if (b === -1 && !st.r.alive) S.arrows = { sink: true };
    if (b === 2 || b === 1 || b === -1) { L.growUp = t('lbl.growUp'); L.sinkDown = t('lbl.sinkDown'); }
    if (b === 3) { L.coral = t('lbl.coral'); L.fusulinid = t('lbl.fusulinid'); S.lens = true; }
    if (b === 0) S.motionArrow = { from: sm.w - 950, to: sm.w - 330 };
    return S;
  },

  stats(app, info) {
    const { t, num, getLang, jaYears } = app.I, st = this.state(app, info), r = st.r;
    const status = r.alive
      ? `<span class="ok">${t('ch2.result.alive', { my: '<b>' + (getLang() === 'ja' ? jaYears(st.tau) : num(st.tau)) + '</b>' })}</span>`
      : `<span class="bad">${t('ch2.result.drowned', { my: '<b>' + (getLang() === 'ja' ? jaYears(st.sim.drownedAt) : num(st.sim.drownedAt)) + '</b>' })}</span>`;
    let h = status + '<br>' + t('ch2.result.thickness', { m: '<b>' + num(r.thick, 100) + '</b>' });
    if (app.clock.mode === 'explore') {
      h += '<br>' + t('ch2.result.growth', { m: '<b>' + num(r.g, r.g < 20 ? 1 : 10) + '</b>' });
      h += '<br>' + t('ch2.result.sink', { m: '<b>' + num(r.s, 1) + '</b>' });
    }
    return h;
  },

  // ---------- inset: map of Panthalassa and the reef's life bars ----------
  drawInset(app, info) {
    const cv = document.getElementById('map');
    const cssW = Math.round(cv.parentElement.clientWidth - 12);
    if (cssW <= 0) return;
    const story = app.clock.mode === 'story', b = story ? info.beat : -1;
    const rows = story ? (b >= 4 ? ['akiyoshi', 'hawaii'] : ['akiyoshi']) : (this.route === 'custom' ? ['akiyoshi', 'hawaii', 'custom'] : ['akiyoshi', 'hawaii']);
    const mapH = Math.round(cssW * 0.58), rowH = 30, barsH = rows.length * rowH + 8;
    const cssH = mapH + barsH;
    const d = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== cssW * d || cv.height !== cssH * d) { cv.width = cssW * d; cv.height = cssH * d; cv.style.height = cssH + 'px'; }
    const c = cv.getContext('2d'), { t } = app.I;
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, cssW, cssH);
    const W = cssW, H = mapH;
    const LAT0 = 52, LAT1 = -32;
    const X = (u) => u * W, Y = (lat) => ((LAT0 - lat) / (LAT0 - LAT1)) * H;
    const ux = (tau) => 0.9 - 0.72 * (tau - TAU_MIN) / (80 - TAU_MIN);
    // ocean, with the warm band from sea temperature
    const og = c.createLinearGradient(0, 0, 0, H);
    for (const lat of [52, 40, 30, 24, 16, 8, 0, -8, -16, -24, -32]) {
      const w = clamp((sstAtLat(lat) - 20) / 8, 0, 1);
      const r = Math.round(16 + 60 * w * w), g2 = Math.round(52 + 40 * w), bl = Math.round(92 - 18 * w);
      og.addColorStop(clamp(Y(lat) / H, 0, 1), `rgb(${r},${g2},${bl})`);
    }
    c.fillStyle = og; c.fillRect(0, 0, W, H);
    // continent (Asian margin), stylised
    c.fillStyle = '#c99a5b';
    c.beginPath(); c.moveTo(0, 0);
    const coast = [[0.15, 52], [0.12, 40], [0.16, 30], [0.13, 22], [0.17, 14], [0.12, 6], [0.15, -2], [0.1, -12], [0.12, -22], [0.08, -32]];
    for (const [u, lat] of coast) c.lineTo(X(u), Y(lat));
    c.lineTo(0, H); c.closePath(); c.fill();
    c.fillStyle = '#b98a55';
    c.beginPath(); c.ellipse(X(0.21), Y(18), W * 0.025, H * 0.07, 0.3, 0, Math.PI * 2); c.fill();
    // trench along the margin
    c.strokeStyle = 'rgba(20,30,50,.8)'; c.lineWidth = 2; c.beginPath();
    coast.forEach(([u, lat], i) => (i ? c.lineTo(X(u + 0.025), Y(lat)) : c.moveTo(X(u + 0.025), Y(lat)))); c.stroke();
    // equator
    c.setLineDash([4, 4]); c.strokeStyle = 'rgba(255,240,200,.75)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(X(0.12), Y(0)); c.lineTo(W, Y(0)); c.stroke(); c.setLineDash([]);
    c.font = '11px system-ui,-apple-system,"Hiragino Sans","Noto Sans CJK JP",sans-serif';
    c.fillStyle = 'rgba(255,240,200,.95)'; c.textBaseline = 'bottom'; c.textAlign = 'right';
    c.fillText(t('lbl.equator'), W - 5, Y(0) - 2);
    if (b === 3) { c.fillStyle = 'rgba(255,220,160,.95)'; c.fillText(t('lbl.warm'), W - 5, Y(14)); }
    // continent name, written up the land strip
    c.save(); c.translate(X(0.055), H - 6); c.rotate(-Math.PI / 2);
    c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(40,24,10,.9)';
    c.fillText(t('lbl.continent'), 0, 0); c.restore();
    c.fillStyle = 'rgba(220,235,245,.85)';
    let fs = 12; const serif = '"Iowan Old Style",Palatino,"Hiragino Mincho ProN","Noto Serif CJK JP",Georgia,serif';
    c.font = `italic ${fs}px ${serif}`;
    while (fs > 8 && c.measureText(t('lbl.panthalassa')).width > W * 0.78) { fs -= 0.5; c.font = `italic ${fs}px ${serif}`; }
    c.textAlign = 'center'; c.textBaseline = 'bottom'; c.fillText(t('lbl.panthalassa'), X(0.59), H - 5);
    // paths
    const tauNow = clamp(Wd.T_REEF - info.age, 0, 80);
    const pathOf = (name, upto, style) => {
      const f = this.routeFn(name); c.beginPath();
      for (let tau = TAU_MIN; tau <= upto + 1e-6; tau += 1) { const x = X(ux(tau)), y = Y(f(tau)); tau === TAU_MIN ? c.moveTo(x, y) : c.lineTo(x, y); }
      c.strokeStyle = style.col; c.lineWidth = style.w; c.setLineDash(style.dash || []); c.stroke(); c.setLineDash([]);
    };
    const active = this.activeRoute(app);
    const shown = story ? rows : (active === 'custom' ? ['akiyoshi', 'hawaii', 'custom'] : ['akiyoshi', 'hawaii']);
    for (const name of shown) {
      const isA = name === active;
      pathOf(name, 80, { col: isA ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.18)', w: 1, dash: [2, 3] });
      pathOf(name, tauNow, { col: isA ? '#fff3c4' : 'rgba(230,230,230,.5)', w: isA ? 2 : 1.3 });
      const f = this.routeFn(name), sim = this.sim(name);
      const alive = sim.drownedAt === null || tauNow < sim.drownedAt;
      // hotspot star at the start
      const hx = X(ux(TAU_MIN)), hy = Y(f(TAU_MIN));
      c.fillStyle = '#ff9d4d'; c.beginPath(); c.arc(hx, hy, 3, 0, Math.PI * 2); c.fill();
      const x = X(ux(tauNow)), y = Y(f(tauNow));
      c.fillStyle = alive ? '#7fe0b0' : '#9aa0a8';
      c.beginPath(); c.arc(x, y, isA ? 4.5 : 3.2, 0, Math.PI * 2); c.fill();
      if (isA) { c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 1.2; c.stroke(); }
    }
    // life bars: how long each reef lives (full bar = 80 Myr), the span written after it
    const y0 = H + 6, x0 = 6;
    c.font = '11px system-ui,-apple-system,"Hiragino Sans","Noto Sans CJK JP",sans-serif';
    const tw = c.measureText(app.I.spanPhrase(80)).width + 8;
    const x1 = W - 6 - tw;
    c.textAlign = 'left'; c.textBaseline = 'middle';
    rows.forEach((name, i) => {
      const sim = this.sim(name), y = y0 + i * rowH, surv = survival(sim);
      const dead = sim.drownedAt !== null;
      c.fillStyle = name === active ? '#f3ecdc' : '#a9a497';
      c.fillText(t('ch2.route.' + name), x0, y + 7);
      const by = y + 20, len = x1 - x0;
      c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(x0, by - 3, len, 6);
      const lived = Math.min(tauNow, surv);
      c.fillStyle = dead && tauNow >= surv ? '#8d939b' : '#7fe0b0';
      c.fillRect(x0, by - 3, len * lived / 80, 6);
      if (dead && tauNow >= surv) {
        const xd = x0 + len * surv / 80;
        c.strokeStyle = '#f0a090'; c.lineWidth = 2; c.beginPath();
        c.moveTo(xd - 4, by - 4); c.lineTo(xd + 4, by + 4); c.moveTo(xd + 4, by - 4); c.lineTo(xd - 4, by + 4); c.stroke();
      }
      c.textAlign = 'right'; c.fillStyle = '#cfc8b6';
      c.fillText(app.I.spanPhrase(dead && tauNow >= surv ? surv : tauNow), W - 6, by);
      c.textAlign = 'left';
    });
    // ticks at 30 and 80 Myr, as on the pamphlet's strip
    c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 1;
    for (const m of [30, 80]) { const x = x0 + (x1 - x0) * m / 80; for (let i = 0; i < rows.length; i++) { const by = y0 + i * rowH + 20; c.beginPath(); c.moveTo(x, by - 6); c.lineTo(x, by + 6); c.stroke(); } }
  },
};

export default ch2;
