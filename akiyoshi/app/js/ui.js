// DOM side of the shell: header, clock and transport, captions, dock (tabs,
// mode toggle, story/explore/end panels) and the About panel. All text comes
// from i18n; this module only wires elements to the app's methods.

import { RATES, RATE_1X } from './timeline.js';

const $ = (id) => document.getElementById(id);
const ICP = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.2v11.6L13.6 8z"/></svg>';
const ICS = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.6 2.6h3v10.8h-3zM9.4 2.6h3v10.8h-3z"/></svg>';
const fmtX = (r) => (r >= 1 ? String(r) : String(r).replace(/^0/, '')) + '×';

export function createUI(app) {
  const { t } = app.I;
  const ui = { capKey: null, capTimer: 0, last: {} };

  // ---------- language ----------
  document.querySelectorAll('#langs button').forEach((b) => {
    b.onclick = () => { app.touch(); app.setLang(b.dataset.lang); };
  });

  // ---------- transport ----------
  $('tPlay').onclick = () => { app.touch(); app.togglePlay(); };
  $('tSlow').onclick = () => { app.touch(); app.setRate(app.clock.rateI - 1); };
  $('tFast').onclick = () => { app.touch(); app.setRate(app.clock.rateI + 1); };
  $('tRate').onclick = () => { app.touch(); app.setRate(RATE_1X); };
  $('tStep').onclick = () => { app.touch(); app.step(); };
  $('tReset').onclick = () => { app.touch(); app.restart(); };

  // ---------- story panel ----------
  $('bPrev').onclick = () => { app.touch(); app.prevBeat(); };
  $('bNext').onclick = () => { app.touch(); app.nextBeat(); };
  $('bRestart').onclick = () => { app.touch(); app.restart(); };
  $('bGoExplore').onclick = () => { app.touch(); app.setMode('explore'); };
  $('bNextCh').onclick = () => { app.touch(); const n = app.nextChapter(); if (n) app.goChapter(n.id, 'story'); };

  // ---------- modes ----------
  $('mStory').onclick = () => { app.touch(); app.setMode('story'); };
  $('mExplore').onclick = () => { app.touch(); app.setMode('explore'); };

  // ---------- time scrubber (explore) ----------
  const scrub = $('scrub');
  scrub.addEventListener('input', () => {
    app.touch();
    const ch = app.chapter, f = scrub.value / 1000;
    app.clock.setAge(ch.start + (ch.end - ch.start) * f);
  });

  // ---------- about ----------
  $('bAbout').onclick = () => {
    app.touch();
    const a = $('about'); a.hidden = !a.hidden; $('bAbout').setAttribute('aria-expanded', String(!a.hidden));
  };
  document.addEventListener('pointerdown', (e) => {
    const a = $('about');
    if (!a.hidden && !a.contains(e.target) && e.target !== $('bAbout')) { a.hidden = true; $('bAbout').setAttribute('aria-expanded', 'false'); }
  });

  // ---------- keyboard ----------
  addEventListener('keyup', (e) => { if (e.key === ' ' && e.target.tagName === 'BUTTON') e.preventDefault(); });
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey || e.altKey) return;
    app.touch();
    if (e.key === ' ') { e.preventDefault(); if (!e.repeat) app.togglePlay(); return; }
    if (e.key === '[' || e.key === ',' || e.key === '-') return app.setRate(app.clock.rateI - 1);
    if (e.key === ']' || e.key === '=' || e.key === '+') return app.setRate(app.clock.rateI + 1);
    if (e.key === '\\') return app.setRate(RATE_1X);
    if (e.key === '.') return app.step();
    if (e.key === 'R' && e.shiftKey) return app.restart();
    if (e.key === 'ArrowRight') return app.nextBeat();
    if (e.key === 'ArrowLeft') return app.prevBeat();
    if (e.key === 'Escape') { $('about').hidden = true; return; }
    if (e.key >= '1' && e.key <= '7') { const c = app.chapters[+e.key - 1]; if (c && !c.soon) app.goChapter(c.id); }
  });

  // ---------- builders ----------
  function buildTabs() {
    const T = $('tabs'); T.textContent = '';
    let soonAdded = false;
    app.chapters.forEach((c) => {
      const b = document.createElement('button');
      b.setAttribute('role', 'tab');
      const n = document.createElement('b'); n.textContent = c.id; b.appendChild(n);
      if (c.soon) {
        b.className = 'soon'; b.disabled = true; b.setAttribute('aria-disabled', 'true');
        b.title = t(`ch${c.id}.title`) + ' · ' + t('ui.comingSoon');
        b.setAttribute('aria-label', b.title);
      } else {
        const s = document.createElement('span'); s.className = 'lg'; s.textContent = t(`ch${c.id}.short`); b.appendChild(s);
        b.title = t(`ch${c.id}.title`);
        b.setAttribute('aria-selected', String(app.chapter && app.chapter.id === c.id));
        b.onclick = () => { app.touch(); app.goChapter(c.id); };
      }
      T.appendChild(b);
      if (c.soon && c.id === app.chapters[app.chapters.length - 1].id && !soonAdded) {
        const s = document.createElement('span'); s.className = 'soonL'; s.textContent = t('ui.comingSoon'); T.appendChild(s); soonAdded = true;
      }
    });
  }

  function buildDots() {
    const D = $('dots'); D.textContent = '';
    D.setAttribute('aria-label', t(`ch${app.chapter.id}.title`));
    app.chapter.beats.forEach((b, i) => {
      const d = document.createElement('button');
      d.appendChild(document.createElement('i'));
      d.setAttribute('aria-label', `${i + 1} / ${app.chapter.beats.length}`);
      d.onclick = () => { app.touch(); app.gotoBeat(i); };
      D.appendChild(d);
    });
  }

  function applyText() {
    document.documentElement.lang = app.I.getLang();
    document.querySelectorAll('#langs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === app.I.getLang())));
    $('langs').setAttribute('aria-label', t('ui.language'));
    $('appTitle').textContent = t('app.title');
    $('sub').textContent = t('app.subtitle');
    $('bAbout').textContent = t('ui.about');
    $('tResetL').textContent = t('ui.restart');
    const tip = (id, s, k) => { $(id).dataset.tip = s + (k ? '   ' + k : ''); $(id).setAttribute('aria-label', s); };
    tip('tReset', t('ui.restart'), '⇧R'); tip('tSlow', t('ui.slower'), '['); tip('tFast', t('ui.faster'), ']');
    tip('tStep', t('ui.step'), '.'); tip('tRate', t('ui.speed') + ' 1×', '\\');
    $('tp').setAttribute('aria-label', t('ui.time'));
    $('bPrevL').textContent = t('ui.prev'); $('bNextL').textContent = t('ui.next');
    $('bRestart').textContent = t('ui.restart'); $('bGoExplore').textContent = t('ui.explore');
    $('mStory').textContent = t('ui.story'); $('mExplore').textContent = t('ui.explore');
    $('scrubL').textContent = t('ui.time'); scrub.setAttribute('aria-label', t('ui.time'));
    $('abWhat').textContent = t('about.what');
    $('abModel').textContent = t('about.model');
    $('abScale').textContent = t('about.scale');
    $('abSrc').textContent = t('about.source');
    document.title = t('app.title') + ' · Mine-Akiyoshidai Deep Time';
    buildTabs();
    if (app.chapter) {
      $('chTitle').textContent = t(`ch${app.chapter.id}.title`);
      $('abCh').textContent = t(app.chapter.aboutKey);
      buildDots();
      app.buildControls();
    }
    ui.last = {};
    ui.capKey = null;
    syncTransport();
    syncEnd(true);
  }

  function syncTransport() {
    const c = app.clock, p = c.playing;
    $('tPlay').innerHTML = p ? ICS : ICP;
    $('tPlay').setAttribute('aria-label', p ? t('ui.pause') : t('ui.play'));
    $('tPlay').dataset.tip = (p ? t('ui.pause') : t('ui.play')) + '   Space';
    $('tRate').textContent = fmtX(RATES[c.rateI]);
    $('tSlow').disabled = c.rateI === 0; $('tFast').disabled = c.rateI === RATES.length - 1;
    document.body.classList.toggle('paused', !p);
  }

  function syncMode() {
    const m = app.clock.mode;
    $('mStory').setAttribute('aria-pressed', String(m === 'story'));
    $('mExplore').setAttribute('aria-pressed', String(m === 'explore'));
    document.body.classList.toggle('explore', m === 'explore');
    syncEnd(true);
  }

  // Which tray panel is visible.
  function syncEnd(force) {
    if (!app.chapter) return;
    const info = app.clock.info();
    const m = app.clock.mode;
    const showEnd = m === 'story' && info.ended;
    const key = m + '|' + showEnd + '|' + app.chapter.id + '|' + app.I.getLang();
    if (!force && ui.last.panel === key) return;
    ui.last.panel = key;
    $('pStory').hidden = m !== 'story' || showEnd;
    $('pEnd').hidden = !showEnd;
    $('pExplore').hidden = m !== 'explore';
    if (showEnd) {
      const n = app.nextChapter();
      const avail = n && !n.soon;
      $('bNextCh').hidden = !avail;
      $('endSoon').hidden = avail || !n;
      if (n) {
        $('bNextCh').textContent = t('ui.next') + ' · ' + t(`ch${n.id}.title`);
        $('endSoon').textContent = t(`ch${n.id}.title`) + ' · ' + t('ui.comingSoon');
      }
    }
    app.layoutDirty = true;
  }

  // Caption: story beats stay up for the whole beat; explore shows them briefly.
  function caption(key, sec) {
    const c = $('cap');
    if (key === ui.capKey) return;
    ui.capKey = key;
    clearTimeout(ui.capTimer);
    if (!key) { c.classList.remove('on'); return; }
    const show = () => {
      c.textContent = t(key); c.classList.add('on');
      if (sec) ui.capTimer = setTimeout(() => { c.classList.remove('on'); }, sec * 1000);
    };
    if (c.classList.contains('on') && !app.reduced) { c.classList.remove('on'); ui.capTimer = setTimeout(show, 380); }
    else show();
  }

  function sync(info) {
    const ch = app.chapter;
    // clock
    const parts = app.I.clockParts(info.age);
    const ck = parts.pre + '|' + parts.num + '|' + parts.unit;
    if (ui.last.clock !== ck) {
      ui.last.clock = ck;
      $('yPre').textContent = parts.pre; $('yNum').textContent = parts.num; $('unit').textContent = parts.unit;
    }
    // stats
    const st = ch.stats(app, info);
    if (ui.last.stats !== st) { ui.last.stats = st; $('stats').innerHTML = st; app.layoutDirty = true; }
    // dots
    if (app.clock.mode === 'story') {
      const dk = info.beat + '|' + info.ended;
      if (ui.last.dots !== dk) {
        ui.last.dots = dk;
        [...$('dots').children].forEach((d, i) => {
          if (i === info.beat && !info.ended) d.setAttribute('aria-current', 'step'); else d.removeAttribute('aria-current');
          d.classList.toggle('done', i < info.beat || info.ended);
        });
        $('bPrev').disabled = info.beat === 0 && info.p < 0.05;
      }
    } else {
      const f = (info.age - ch.start) / (ch.end - ch.start);
      const v = String(Math.round(f * 1000));
      if (document.activeElement !== scrub && scrub.value !== v) scrub.value = v;
    }
    if (app.clock.playing !== ui.last.playing) { ui.last.playing = app.clock.playing; syncTransport(); }
    syncEnd(false);
  }

  return { applyText, syncTransport, syncMode, syncEnd, caption, sync, buildTabs };
}
