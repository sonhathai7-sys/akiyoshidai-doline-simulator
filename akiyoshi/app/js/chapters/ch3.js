// Chapter 3 (260 -> 250 Ma): the volcano and its limestone reach the trench.
// Sand, mud and chert are scraped off the plate and pile up (accretionary
// complex); deep below, the plate-boundary fault cuts the limestone from the
// volcano; the volcano goes on into the mantle; the limestone rises along a
// giant splay fault and ends upside down.
//
// Computed: a discrete-element model of frictional, bonded grains
// (js/dem/physics.js). Story mode plays a recording of one run of it
// (data/ch3-story.json, made by tools/bake.mjs); explore mode computes it live
// in a worker. Guided: where the splay fault forms, the limestone's speed along
// it, and the turning over. The readout says so while it happens.

import { drawCollision, moment } from '../dem/scene.js';
import { decode } from '../dem/track.js';
import { Live } from '../dem/live.js';
import { T_END, travelAt, ageAt } from '../dem/story.js';

const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const A = ageAt;
const JOIN = (v) => Math.round(100 * Math.pow(40, v / 100));             // slider 0..100 -> strength 100..4000
const DEF = { kind: 'a', join: 62, sed: 14, splay: true, roll: true };

const ch3 = {
  id: 3, start: 260, end: 250, exploreRate: 0.22, aboutKey: 'about.ch3', inset: false,
  beats: [
    { key: 'ch3.b1', at: 260, to: A(42), secs: 12, hold: 2.5 },
    { key: 'ch3.b2', at: A(42), to: A(105), secs: 11, hold: 0.5 },
    { key: 'ch3.b3', at: A(105), to: A(166), secs: 9, hold: 0 },
    { key: 'ch3.b4', at: A(166), to: A(238), secs: 13, hold: 0 },
    { key: 'ch3.b5', at: A(238), to: A(300), secs: 11, hold: 1 },
    { key: 'ch3.b6', at: A(300), to: A(456), secs: 17, hold: 0 },
    { key: 'ch3.b7', at: A(456), to: 250, secs: 12, hold: 0 },
  ],
  story: null, loading: null, failed: false,
  set: { ...DEF }, live: null, q: 1, slow: 0, dirty: true, timer: 0, wait: 0, m: null,

  enter(app) {
    if (!this.story && !this.loading) {
      this.loading = fetch(new URL('../../data/ch3-story.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then((j) => { this.story = decode(j); }).catch(() => { this.failed = true; });
    }
    if (app.clock.mode === 'explore') this.launch(app);
  },
  setMode(app, m) { if (m === 'explore') { app.clock.age = this.start; app.clock.playing = true; this.launch(app); } },

  // ---------- the live experiment ----------
  params() {
    const s = this.set;
    return { bCap: JOIN(s.join), sed: s.sed, seamount: s.kind === 'none' ? 0 : 1, stopAt: s.kind === 'b' ? 110 : 0, splay: s.kind === 'a' && s.splay ? 1 : 0, roll: s.roll ? 1 : 0 };
  },
  launch(app) {
    if (!this.live) this.live = new Live();
    const p = this.params();
    if (this.dirty || !this.live.track) { this.dirty = false; this.ran = { ...this.set };
      if (this.live.speed && this.live.speed < 8) p.speed = 2.2;          // slow device: fewer steps per unit of travel
      this.live.start(p, 1); }
    this.live.want(30);
  },
  // A changed setting starts the experiment again from the beginning.
  change(app, patch) {
    app.touch(); Object.assign(this.set, patch); this.dirty = true; this.syncCtl();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { if (app.chapter !== this || app.clock.mode !== 'explore') return; app.clock.age = this.start; app.clock.playing = true; this.launch(app); app.ui.syncTransport(); }, 350);
  },

  buildControls(app, el) {
    const { t } = app.I, ctl = (label, tag = 'div') => { const d = document.createElement(tag); d.className = 'ctl'; const s = document.createElement('span'); s.textContent = label; d.appendChild(s); el.appendChild(d); return d; };
    const kind = ctl(t('ch3.ctrl.kind')), g = document.createElement('div'); g.className = 'gr'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', t('ch3.ctrl.kind'));
    for (const k of ['a', 'b', 'none']) { const b = document.createElement('button'); b.textContent = t('ch3.kind.' + k); b.dataset.kind = k; b.onclick = () => this.change(app, { kind: k }); g.appendChild(b); }
    kind.appendChild(g);
    const slider = (id, label, key, min, max) => {
      const l = ctl(label, 'label'), r = document.createElement('input'), v = document.createElement('span');
      r.type = 'range'; r.min = min; r.max = max; r.step = 1; r.id = id; r.value = this.set[key]; r.setAttribute('aria-label', label); v.className = 'val'; v.id = id + 'V';
      r.oninput = () => this.change(app, { [key]: +r.value }); l.append(r, v);
    };
    slider('c3Join', t('ch3.ctrl.join'), 'join', 0, 100);
    slider('c3Sed', t('ch3.ctrl.sed'), 'sed', 6, 20);
    const fx = document.createElement('div'); fx.className = 'ctl'; const q = document.createElement('div'); q.className = 'gr'; q.setAttribute('role', 'group');
    for (const k of ['splay', 'roll']) { const b = document.createElement('button'); b.textContent = t('ch3.ctrl.' + k); b.dataset.fx = k; b.onclick = () => this.change(app, { [k]: !this.set[k] }); q.appendChild(b); }
    fx.appendChild(q); el.appendChild(fx);
    this.I = app.I; this.syncCtl();
  },
  syncCtl() {
    const s = this.set, t = this.I && this.I.t; if (!t) return;
    document.querySelectorAll('#ctrls [data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === s.kind)));
    document.querySelectorAll('#ctrls [data-fx]').forEach((b) => { b.setAttribute('aria-pressed', String(s[b.dataset.fx] && s.kind === 'a' && (b.dataset.fx !== 'roll' || s.splay))); b.disabled = s.kind !== 'a' || (b.dataset.fx === 'roll' && !s.splay); });
    const j = document.getElementById('c3Join'), d = document.getElementById('c3Sed'); if (!j) return;
    j.disabled = s.kind === 'none';
    document.getElementById('c3JoinV').textContent = t(s.join < 40 ? 'ch3.v.weak' : s.join < 85 ? 'ch3.v.mid' : 'ch3.v.strong');
    document.getElementById('c3SedV').textContent = t(s.sed < 11 ? 'ch3.v.little' : s.sed < 17 ? 'ch3.v.mid' : 'ch3.v.much');
    if (+j.value !== s.join) j.value = s.join; if (+d.value !== s.sed) d.value = s.sed;
  },

  track(app) { return app.clock.mode === 'explore' ? (this.live && this.live.ready ? this.live.track : null) : this.story; },

  update(app, info, dt) {
    const c = app.clock;
    // if frames stay slow even at the lowest canvas resolution, draw the rock coarser
    this.slow = app.frameAvg > 34 ? this.slow + dt : Math.max(0, this.slow - dt);
    if (this.slow > 4 && this.q > 0.65) { this.q -= 0.2; this.slow = 0; }
    if (c.mode === 'explore' && this.live) {
      // keep a little ahead of the clock; the clock waits if the physics is slower
      const T = travelAt(info.age); this.live.want(Math.min(T_END + 1, T + 8 + 6 * c.rate));
      const head = this.live.ready ? this.live.track.head : 0, late = T > head && head < T_END;
      if (late) { c.age = Math.min(this.start, ageAt(head)); info.age = c.age; }
      if (info.age <= this.end + 1e-6 && head < T_END) { c.age = ageAt(Math.min(head, T_END - 0.5)); }
      this.wait = !this.live.ready ? this.wait + dt : 0;
    } else this.wait = this.story ? 0 : this.wait + dt;
    this.m = moment(this.track(app), travelAt(info.age));
  },

  camera(app, info) {
    const v = (x0, x1, ax, fit) => ({ from: -x1, to: -x0, anchor: -(ax ?? (x0 + x1) / 2), fit }), T = travelAt(info.age), c = this.m && this.m.cap;
    if (app.clock.mode === 'explore') { const f = smooth(60, 190, T); return v(-22 * f + 40 * (1 - f), 238 * f + 330 * (1 - f), 120 * f + 200 * (1 - f), f < 0.5 || (this.ran || this.set).kind !== 'a'); }
    switch (info.beat) {
      case 0: return v(66, 336, 205, true);
      case 1: return v(30, 272, 170, true);
      case 2: return v(16, 232, c ? c.x : 150);
      case 3: return v(-8, 200, c ? c.x : 120);
      case 4: return v(8, 208, c ? c.x : 110);
      case 5: return v(20, 206, c ? c.x : 118);
      default: return v(-22, 240, 112);
    }
  },

  draw(app, info, V, ctx, dpr) {
    const { t } = app.I, story = app.clock.mode === 'story', b = story ? info.beat : -1, T = travelAt(info.age), m = this.m, ev = m ? m.ev : {}, kind = story ? 'a' : (this.ran || this.set).kind;
    const L = {}, on = (k, c, key) => { if (c) L[k] = t('lbl.' + (key || k)); }, M = {};
    const cut = ev.cut !== undefined && T >= ev.cut, splay = ev.splay !== undefined && T >= ev.splay;
    on('reef', b === 0); on('limestone', b >= 1 || (b === -1 && kind !== 'none'));
    on('seamount', b === 0 || b === 2 || b === 3 || (b === -1 && kind !== 'none')); on('trench', b === 0 || (b === -1 && T < 30));
    on('fill', b === 0 || b === 1, 'trenchFill'); on('chert', b === 1); on('accretion', b === 1 || b === 2 || b === 6 || b === -1);
    on('continent', b <= 1 || b === 6); on('plate', b === 0 || b === 1);
    on('decollement', b === 1 || b === 3); on('splay', splay && (b === 4 || b === -1) && T < ev.splay + 130);
    on('up', (b === 5 || b === 6 || (b === -1 && splay)) && m && m.cap && m.cap.frac > 0.6);
    if (b === 3) L.decX = (q) => (q.cap ? q.cap.x + 6 : 110); if (b === 1) L.decX = () => 128;
    if (b === 6) L.accX = 66; if (b === 2) L.seamountDx = 20;
    if (b === 0) L.plateX = 262; if (b === 1) L.plateX = 214;
    if (b === 1 && m) { L.fillX = m.smX - 52; L.chertX = m.smX - 72; }
    if (b === 0 || b === 1) M.push = b === 0 ? 176 : 236;
    M.sink = b === 3 || (b === -1 && cut && kind === 'a');
    M.splay = splay ? 0.95 * smooth(0, 6, T - ev.splay) * (1 - smooth(70, 130, T - ev.splay)) : 0;
    M.rise = b === 4 && splay && T > ev.splay + 6;
    M.up = !!L.up;
    const loading = !m && this.wait > 0.35 ? t(this.failed && story ? 'ch3.noData' : story ? 'ui.loading' : 'ch3.computing') : '';
    drawCollision(ctx, app.renderer.kit, V, dpr, { track: this.track(app), T, seamount: kind !== 'none', time: app.time, reduced: app.reduced, fault: 1, quality: this.q, marks: M, labels: L, trail: b >= 4 || (b === -1 && splay), scale: t('lbl.notToScale'), message: loading });
  },

  // What has become of the limestone, read from the run itself.
  fate(m, kind) {
    if (kind === 'none' || !m.cap && !m.ev.gone && kind === 'none') return 'none';
    if (!m.cap || m.cap.frac < 0.5) return 'gone';
    if (m.ev.cut === undefined || m.T < m.ev.cut) return 'joined';
    if (m.cap.cover < 24 && m.ev.splay !== undefined && m.T > m.ev.splay + 150) return 'up';
    if (m.guided) return 'rising';
    return m.cap.cover < 10 ? 'front' : 'cut';
  },

  stats(app) {
    const { t } = app.I, m = this.m; if (!m) return '&nbsp;';
    const kind = app.clock.mode === 'story' ? 'a' : (this.ran || this.set).kind, f = this.fate(m, kind), cls = f === 'gone' ? 'bad' : f === 'up' || f === 'cut' || f === 'rising' ? 'ok' : '';
    let h = `<span class="${cls}">${t('ch3.st.' + f)}</span>`;
    if (m.cap && m.cap.frac >= 0.5 && kind !== 'none') { const d = m.cap.turn > 180 ? 360 - m.cap.turn : m.cap.turn; h += '<br>' + t('ch3.st.turn', { d: '<b>' + Math.round(d / 5) * 5 + '</b>' }); }
    return h + '<br>' + t(m.guided ? 'ch3.tag.guided' : 'ch3.tag.physics');
  },

  // Explore captions follow what this run did, not the story.
  exploreCaption(app, info) {
    const m = this.m; if (!m) return null; const kind = (this.ran || this.set).kind, e = m.ev, T = m.T, end = info.ended || T > T_END - 3;
    if (T < 50) return 'ch3.x.start';
    if (kind === 'none') return T > 120 ? 'ch3.x.none' : null;
    if (!m.cap || m.cap.frac < 0.5) return 'ch3.x.gone';
    if (kind === 'b' && e.stop !== undefined && T > e.stop + 25) return 'ch3.x.jam';
    if (end) return m.cap.cover < 24 ? 'ch3.x.up' : 'ch3.x.deep';
    if (e.splay !== undefined && T > e.splay) return T > e.splay + 150 && m.cap.cover < 24 ? 'ch3.x.up' : 'ch3.x.splay';
    if (e.cut !== undefined && T >= e.cut) return e.cut < 125 ? 'ch3.x.cutEarly' : 'ch3.x.cutDeep';
    return null;
  },
};

export default ch3;
