// Strings and number formatting. Every visible string comes from
// i18n/{ja,vi,en}.json (flat key -> string, with {name} placeholders).

export const LANGS = ['ja', 'vi', 'en'];
const LOCALE = { ja: 'ja-JP', vi: 'vi-VN', en: 'en-US' };
const dicts = {};
let lang = 'ja';
export const usedKeys = new Set();   // for the test harness

export async function loadAll() {
  await Promise.all(LANGS.map(async (l) => {
    try {
      const r = await fetch(`i18n/${l}.json`, { cache: 'no-cache' });
      dicts[l] = r.ok ? await r.json() : {};
    } catch (e) { dicts[l] = {}; }
  }));
}

export function setLang(l) { if (LANGS.includes(l)) lang = l; }
export function getLang() { return lang; }
export function has(key) { return key in (dicts[lang] || {}); }

/** Look up a key and fill {placeholders}. Falls back to English, then the key. */
export function t(key, vars) {
  usedKeys.add(key);
  let s = (dicts[lang] && dicts[lang][key]) ?? (dicts.en && dicts.en[key]) ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}

/** Locale number with grouping, rounded to `step`. */
export function num(x, step = 1) {
  const v = Math.round(x / step) * step;
  const digits = step < 1 ? Math.max(0, Math.ceil(-Math.log10(step))) : 0;
  return v.toLocaleString(LOCALE[lang], { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

/** Japanese years: Myr -> "3億4000万年", "8500万年", "0年". */
export function jaYears(myr) {
  const man = Math.round(myr * 100);        // units of 10,000 years
  if (man <= 0) return '0年';
  const oku = Math.floor(man / 10000), rest = man % 10000;
  return (oku ? oku + '億' : '') + (rest ? rest + '万' : '') + '年';
}

// Display precision of ages: whole Myr above 10 Ma, 0.1 below.
const ageStep = (ma) => (ma >= 10 ? 1 : 0.1);

/** The clock: {pre, num, unit} so the number can be set large (Deep Time style). */
export function clockParts(ma) {
  if (ma <= 0.0005) return { pre: '', num: t('time.now'), unit: '' };
  const step = ageStep(ma), v = Math.round(ma / step) * step;
  const tpl = t('time.mya', { n: '\u0001' });
  let [pre, post] = tpl.split('\u0001');
  if (post === undefined) post = '';
  if (lang === 'ja') {
    // "約{n}前" with n = "3億4000万年": large "3億4000万", unit "年前".
    const s = jaYears(v);
    return { pre: pre.trim(), num: s.replace(/年$/, ''), unit: '年' + post.trim() };
  }
  return { pre: pre.trim(), num: num(v, step), unit: post.trim() };
}

/** A full age phrase, e.g. "about 340 million years ago". */
export function agePhrase(ma) {
  const step = ageStep(ma), v = Math.round(ma / step) * step;
  return t('time.mya', { n: lang === 'ja' ? jaYears(v) : num(v, step) });
}

/** A duration phrase, e.g. "30 million years" / "3000万年" (key time.span). */
export function spanPhrase(myr) {
  const v = Math.round(myr);
  return t('time.span', { n: lang === 'ja' ? jaYears(v) : num(v) });
}

export function localeOf(l = lang) { return LOCALE[l]; }
