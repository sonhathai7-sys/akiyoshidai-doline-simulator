// Test runner for phase 1 (chapters 1-2 and the shell).
//   node tests/run.js            (from the app folder; needs playwright and /usr/bin/google-chrome)
// It serves the app folder itself on a free local port, then:
//   1. unit-checks the models (depth, thickness, reef survival on the presets);
//   2. loads the page in JA, VI and EN at 1180x820 and 820x1180 (touch);
//   3. checks for console errors and for missing i18n keys;
//   4. steps through every beat of chapters 1-2 in story mode, the end panel,
//      explore mode with all three routes, the About panel and the language switch;
//   5. saves up to 10 screenshots to tests/shots/.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const net = require('net');
const { pathToFileURL } = require('url');

const APP = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const LANGS = ['ja', 'vi', 'en'];
const SIZES = [{ w: 1180, h: 820, name: 'land' }, { w: 820, h: 1180, name: 'port' }];
let fails = 0, passes = 0;
const ok = (cond, msg) => { if (cond) { passes++; } else { fails++; console.log('FAIL', msg); } };
const near = (v, target, tol, msg) => ok(Math.abs(v - target) <= tol, `${msg}: got ${v.toFixed(2)}, want ${target}±${tol}`);

function freePort() {
  return new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
}

async function unit() {
  const C = await import(pathToFileURL(path.join(APP, 'js/section2d/cooling.js')).href);
  const W = await import(pathToFileURL(path.join(APP, 'js/section2d/world.js')).href);
  const R = await import(pathToFileURL(path.join(APP, 'js/section2d/reef.js')).href);
  const T = await import(pathToFileURL(path.join(APP, 'js/timeline.js')).href);
  const out = {};
  // depth: 2500 + 350 sqrt(t), flattening toward ~6400 m
  out.depth = { 0: C.seafloorDepth(0), 30: C.seafloorDepth(30), 80: C.seafloorDepth(80), 200: C.seafloorDepth(200) };
  near(out.depth[0], 2500, 1, 'depth at 0 Myr');
  near(out.depth[30], 2500 + 350 * Math.sqrt(30), 30, 'depth at 30 Myr (half-space)');
  ok(out.depth[80] < 2500 + 350 * Math.sqrt(80) && out.depth[80] > 5300, 'depth at 80 Myr flattens below half-space: ' + out.depth[80].toFixed(0));
  ok(out.depth[200] < 6400 && out.depth[200] > 6100, 'depth at 200 Myr near plate limit: ' + out.depth[200].toFixed(0));
  let mono = true, prev = -1, prevRate = Infinity;
  for (let t = 1; t <= 300; t += 1) { const d = C.seafloorDepth(t), r = C.subsidenceRate(t); if (d <= prev || r > prevRate + 1e-9) mono = false; prev = d; prevRate = r; }
  ok(mono, 'depth rises and subsidence rate falls monotonically');
  // thickness: 2.32 sqrt(kappa t), capped
  out.thick = { 30: C.lithosphereThickness(30), 80: C.lithosphereThickness(80), 200: C.lithosphereThickness(200) };
  near(out.thick[30], 2.32 * Math.sqrt(1e-6 * 30 * 3.15576e13) / 1000, 1.5, 'thickness at 30 Myr');
  ok(out.thick[200] <= 125 && out.thick[200] > 100, 'thickness capped near 100-125 km: ' + out.thick[200].toFixed(1));
  // story dates in the world model
  const sm345 = W.seamountAt(345), sm340 = W.seamountAt(340);
  ok(W.seamountAt(350.5) === null, 'no seamount before the eruption (350 Ma)');
  near(sm345.summit, 0, 5, 'summit reaches the sea surface at 345 Ma');
  near(sm340.summit, 0, 1, 'planed summit at sea level when the reef starts (340 Ma)');
  ok(sm340.rFlat > 20, 'planed summit is flat-topped');
  // reef survival on the presets
  const depthAt = (tau) => W.summitDepth(340 - tau);
  const sA = R.simulateReef({ depthAt, latAt: R.ROUTES.akiyoshi }), sH = R.simulateReef({ depthAt, latAt: R.ROUTES.hawaii });
  out.survival = { akiyoshi: R.survival(sA), hawaii: R.survival(sH) };
  out.limestone = { akiyoshi: sA.thick[sA.n - 1], hawaii: sH.thick[sH.n - 1] };
  near(out.survival.akiyoshi, 80, 0.01, 'Akiyoshi route survives to the trench');
  ok(sA.drownedAt === null, 'Akiyoshi reef never drowns');
  near(out.survival.hawaii, 30, 2, 'Hawaii-like route drowns after ~30 Myr');
  ok(out.limestone.akiyoshi > 1400 && out.limestone.akiyoshi < 1900, 'Akiyoshi limestone ~1.6 km (brief: about 1.7 km): ' + out.limestone.akiyoshi.toFixed(0));
  // custom: constant cool latitude drowns quickly, warm survives
  const sC = R.simulateReef({ depthAt, latAt: () => 35 }), sW = R.simulateReef({ depthAt, latAt: () => 10 });
  ok(sC.drownedAt !== null && sC.drownedAt < 10, 'custom 35 deg drowns early');
  ok(sW.drownedAt === null, 'custom 10 deg survives');
  // timeline maths
  const st = T.buildStory([{ key: 'a', at: 380, to: 370, secs: 10, hold: 2 }, { key: 'b', at: 370, to: 370, secs: 5, hold: 5 }]);
  near(T.storyAt(st, 1).age, 380, 1e-9, 'story hold');
  near(T.storyAt(st, 6).age, 375, 1e-9, 'story linear');
  ok(T.storyAt(st, 15).ended, 'story end');
  return out;
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const f of fs.readdirSync(SHOTS)) if (/\.(png|jpg)$/.test(f)) fs.unlinkSync(path.join(SHOTS, f));
  const models = await unit();
  console.log('models', JSON.stringify(models, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)));

  const port = await freePort();
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: APP, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  const base = `http://127.0.0.1:${port}/index.html`;
  const dict = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(fs.readFileSync(path.join(APP, 'i18n', l + '.json'), 'utf8'))]));
  const used = new Set();
  let shots = 0;
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-networking', '--disable-component-update', '--no-first-run'],
  });
  const wanted = {
    'ja-land-ch1-b2': 'ch1 beat 2 (plate cooling), JA landscape',
    'ja-land-ch1-b5': 'ch1 beat 5 (reef born, lens), JA landscape',
    'en-land-ch2-b3': 'ch2 beat 3 (growth vs sinking), EN landscape',
    'en-land-ch2-b6': 'ch2 beat 6 (trench), EN landscape',
    'vi-land-ch2-explore': 'ch2 explore, custom route at 38 deg, VI landscape',
    'en-land-ch1-end': 'ch1 end panel, EN landscape',
    'ja-land-about': 'About panel, JA landscape',
    'ja-port-ch1-b1': 'ch1 beat 1 (ridge), JA portrait',
    'vi-port-ch2-b5': 'ch2 beat 5 (Hawaii comparison), VI portrait',
    'en-port-ch1-explore': 'ch1 explore, plate age 80 Myr, EN portrait',
  };
  const snap = async (page, name) => {
    if (!wanted[name] || shots >= 10) return;
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(SHOTS, name + '.jpg'), type: 'jpeg', quality: 82 });
    shots++;
  };

  for (const size of SIZES) {
    for (const lang of LANGS) {
      const tag = `${lang}-${size.name}`;
      const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, hasTouch: true, isMobile: false, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const errors = [];
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      await page.goto(`${base}?lang=${lang}`);
      await page.waitForFunction(() => window.__app && window.__app.ready, null, { timeout: 15000 });
      await page.waitForTimeout(400);
      ok((await page.evaluate(() => document.documentElement.lang)) === lang, `${tag}: html lang`);

      // story mode: every beat of chapters 1 and 2, using the dock's Next button
      for (const ch of [1, 2]) {
        await page.evaluate((ch) => __app.goChapter(ch, 'story'), ch);
        const n = await page.evaluate(() => __app.chapter.beats.length);
        for (let i = 0; i < n; i++) {
          if (i > 0) await page.tap('#bNext');
          await page.evaluate(() => { const c = __app.clock; c.tau += 0.6 * c.story.segs[c.info().beat].secs; c.playing = false; });
          // captions cross-fade (about 0.4 s) before the new text appears
          await page.waitForFunction(() => { const a = __app; return document.getElementById('cap').textContent === a.I.t(a.chapter.beats[a.clock.info().beat].key); }, null, { timeout: 3000 }).catch(() => {});
          const st = await page.evaluate(() => {
            const a = __app, info = a.clock.info();
            return { beat: info.beat, cap: document.getElementById('cap').textContent, want: a.I.t(a.chapter.beats[info.beat].key),
              age: info.age, clock: document.getElementById('yNum').textContent, stats: document.getElementById('stats').textContent };
          });
          ok(st.beat === i, `${tag} ch${ch}: reached beat ${i + 1} (got ${st.beat + 1})`);
          ok(st.cap === st.want, `${tag} ch${ch} b${i + 1}: caption matches its beat`);
          ok(st.clock.length > 0 && st.stats.length > 0, `${tag} ch${ch} b${i + 1}: clock and readouts shown`);
          await snap(page, `${tag}-ch${ch}-b${i + 1}`);
        }
        // past the last beat: end panel
        await page.tap('#bNext');
        await page.waitForTimeout(250);
        const end = await page.evaluate(() => ({ end: !document.getElementById('pEnd').hidden, next: !document.getElementById('bNextCh').hidden, soon: !document.getElementById('endSoon').hidden, age: __app.clock.age }));
        ok(end.end, `${tag} ch${ch}: end panel shown`);
        ok(ch === 1 ? end.next : end.soon, `${tag} ch${ch}: end offers ${ch === 1 ? 'chapter 2' : 'coming soon'}`);
        ok(Math.abs(end.age - (ch === 1 ? 340 : 260)) < 1e-6, `${tag} ch${ch}: clock at chapter end`);
        if (ch === 1) await snap(page, `${tag}-ch1-end`);
        if (ch === 1) {
          await page.tap('#bNextCh'); await page.waitForTimeout(200);
          ok((await page.evaluate(() => __app.chapter.id)) === 2, `${tag}: Next chapter opens chapter 2`);
        }
      }
      // coming-soon tabs are not clickable
      const soon = await page.evaluate(() => [...document.querySelectorAll('#tabs button.soon')].every((b) => b.disabled));
      ok(soon, `${tag}: chapters 3-7 disabled`);

      // explore mode, chapter 1: probe slider
      await page.evaluate(() => __app.goChapter(1, 'story'));
      await page.tap('#mExplore');
      await page.waitForTimeout(200);
      await page.evaluate(() => { const r = document.getElementById('c1Age'); r.value = 80; r.dispatchEvent(new Event('input')); __app.clock.playing = false; });
      await page.waitForTimeout(200);
      const p80 = await page.evaluate(() => document.getElementById('stats').textContent);
      ok(/5[,.]?[45]00/.test(p80.replace(/\s/g, '')), `${tag}: ch1 probe at 80 Myr reads ~5,500 m (${p80})`);
      await snap(page, `${tag}-ch1-explore`);

      // explore mode, chapter 2: presets and custom latitude
      await page.evaluate(() => __app.goChapter(2, 'explore'));
      await page.waitForTimeout(150);
      for (const r of ['akiyoshi', 'hawaii']) {
        await page.tap(`#ctrls [data-route=${r}]`);
        await page.evaluate(() => { __app.clock.setAge(261); __app.clock.playing = false; });
        await page.waitForTimeout(150);
        const s = await page.evaluate(() => { const c = __app.chapter, st = c.state(__app, __app.clock.info()); return { alive: st.r.alive, drowned: st.sim.drownedAt, cls: document.querySelector('#stats span').className }; });
        if (r === 'akiyoshi') ok(s.alive && s.cls === 'ok', `${tag}: Akiyoshi alive at 261 Ma`);
        else ok(!s.alive && Math.abs(s.drowned - 30) < 2 && s.cls === 'bad', `${tag}: Hawaii-type drowned at ~30 Myr`);
      }
      await page.evaluate(() => { __app.clock.setAge(330); });
      await page.tap('#ctrls [data-route=custom]');
      await page.evaluate(() => { const r = document.getElementById('c2Lat'); r.value = 38; r.dispatchEvent(new Event('input')); __app.clock.setAge(300); __app.clock.playing = false; });
      await page.waitForTimeout(200);
      const cu = await page.evaluate(() => { const c = __app.chapter, st = c.state(__app, __app.clock.info()); return { route: c.route, alive: st.r.alive, d: st.sim.drownedAt }; });
      ok(cu.route === 'custom' && !cu.alive && cu.d < 14, `${tag}: custom route at 38 deg drowns soon after the change (${cu.d})`);
      await snap(page, `${tag}-ch2-explore`);
      await page.evaluate(() => __app.chapter.setRoute(__app, 'akiyoshi'));

      // About panel
      await page.evaluate(() => __app.goChapter(1, 'story'));
      await page.tap('#bAbout'); await page.waitForTimeout(150);
      const ab = await page.evaluate(() => { const a = document.getElementById('about'); return { open: !a.hidden, txt: a.textContent.length }; });
      ok(ab.open && ab.txt > 200, `${tag}: About opens with text`);
      await snap(page, `${tag}-about`);
      await page.evaluate(() => { document.getElementById('about').hidden = true; });

      // visible text has no raw keys or unfilled placeholders
      const raw = await page.evaluate(() => {
        const t = document.getElementById('ui').innerText;
        return (t.match(/\{\w+\}|\b(?:ch\d|lbl|ui|about|time|app)\.[a-zA-Z]\w*/g) || []).slice(0, 5);
      });
      ok(raw.length === 0, `${tag}: no raw keys/placeholders in the UI (${raw.join(', ')})`);

      // layout: caption above the dock, clock and header not overlapping, nothing off-screen
      const lay = await page.evaluate(() => {
        const r = (id) => document.getElementById(id).getBoundingClientRect();
        const cap = r('cap'), dock = r('dock'), hd = r('hd'), ck = r('clock'), tp = r('tp');
        const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        return { capAbove: cap.bottom <= dock.top + 1, hdClock: overlap(hd, ck), tpIn: tp.left >= 0 && tp.right <= innerWidth,
          dockIn: dock.left >= 0 && dock.right <= innerWidth + 0.5, barW: document.getElementById('bar').scrollWidth, W: innerWidth };
      });
      ok(lay.capAbove, `${tag}: caption sits above the dock`);
      ok(!lay.hdClock, `${tag}: header and clock do not overlap`);
      ok(lay.tpIn && lay.dockIn, `${tag}: transport and dock inside the window`);

      // language switch is remembered
      const other = LANGS[(LANGS.indexOf(lang) + 1) % 3];
      await page.tap(`#langs button[data-lang=${other}]`);
      await page.waitForTimeout(150);
      const ls = await page.evaluate(() => { try { return localStorage.getItem('akiyoshi-deeptime.lang'); } catch (e) { return 'n/a'; } });
      ok(ls === other, `${tag}: language choice stored (${ls})`);
      await page.evaluate((l) => __app.setLang(l), lang);

      (await page.evaluate(() => [...__app.I.usedKeys])).forEach((k) => used.add(k));
      const appErr = await page.evaluate(() => __app.errors);
      ok(errors.length === 0 && appErr.length === 0, `${tag}: no console errors ${JSON.stringify(errors.concat(appErr)).slice(0, 300)}`);
      await ctx.close();
    }
  }

  // reduced motion still works
  {
    const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(`${base}?lang=ja`);
    await page.waitForFunction(() => window.__app && window.__app.ready);
    await page.waitForTimeout(500);
    ok((await page.evaluate(() => __app.reduced)) === true && errs.length === 0, 'prefers-reduced-motion honoured without errors');
    await ctx.close();
  }
  await browser.close();
  srv.kill();

  // every key the page used exists in all three files
  const missing = [];
  for (const k of used) for (const l of LANGS) if (!(k in dict[l])) missing.push(`${l}:${k}`);
  ok(missing.length === 0, 'i18n keys used by the page exist in ja/vi/en: missing ' + missing.join(', '));
  console.log(`i18n keys used: ${used.size}`);
  console.log(`screenshots: ${shots} in ${path.relative(process.cwd(), SHOTS) || SHOTS}`);
  console.log(`${passes} passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
