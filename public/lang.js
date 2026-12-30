'use strict';
// Languages: English, Serbian in Latin script and Serbian in Cyrillic script. The translations are in lib/translations/.
// The server puts them at the top of this file as TRANSLATIONS when it sends it to the page, and loads this file itself
// too, for emails.
const Lang = (({ sr: SR, errors: ERRORS }) => {
  // Serbian has three plural forms: 1 runda, 2 runde, 5 rundi
  const plural = ([one, few, many], n) => {
    const a = Math.abs(n) % 10,
      b = Math.abs(n) % 100;
    return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
  };
  // Which of the values the plural follows: the last {n} of the English text
  const counted = key => Number(key.match(/\{\d\}/g).at(-1)[1]);

  const PAIRS = { lj: 'љ', nj: 'њ', dž: 'џ' },
    ONE = Object.fromEntries(
      [...'abvgdđežzijklmnoprstćufhcčš'].map((c, i) => [c, [...'абвгдђежзијклмнопрстћуфхцчш'][i]]),
    );
  const upper = s => s !== s.toLowerCase();
  // A word where the two letters are separate sounds (injekcija, nadživeti) would need [[ ]] or other wording; none is used above
  const cyrillic = s =>
    s
      .split(/(\{\d\}|\[\[.*?\]\])/)
      .map((part, i) =>
        i % 2
          ? part
          : part.replace(/lj|nj|dž|[a-zčćđšž]/gi, c => {
              const l = c.toLowerCase(),
                x = PAIRS[l] || ONE[l];
              return !x ? c : upper(c[0]) ? x.toUpperCase() : x;
            }),
      )
      .join('');

  const LIST = ['en', 'sr-Latn', 'sr-Cyrl'];
  function text(lang, key, args = []) {
    let s = key;
    if (lang !== 'en' && Object.hasOwn(SR, key)) {
      s = SR[key];
      if (Array.isArray(s)) s = plural(s, args[counted(key)]);
      if (lang === 'sr-Cyrl') s = cyrillic(s);
      s = s.replace(/\[\[|\]\]/g, '');
    }
    return s.replace(/\{(\d)\}/g, (m, i) => (i in args ? String(args[i]) : m));
  }
  const patterns = ERRORS.filter(k => k.includes('{0}')).map(k => [
    k,
    new RegExp(
      '^' +
        k
          .split(/\{\d\}/)
          .map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('([\\s\\S]*)') +
        '$',
    ),
  ]);
  function error(lang, message) {
    if (Object.hasOwn(SR, message)) return text(lang, message);
    for (const [k, r] of patterns) {
      const m = r.exec(message);
      if (m)
        return text(
          lang,
          k,
          m.slice(1).map(a => (Object.hasOwn(SR, a) ? text(lang, a) : a)),
        );
    }
    return message;
  }
  if (typeof document === 'undefined') return { LIST, text, error, SR, cyrillic };

  /* ---------- on the page ---------- */
  const KEY = 'language',
    root = document.documentElement;
  const chosen = () => {
    try {
      const l = localStorage.getItem(KEY);
      return LIST.includes(l) ? l : null;
    } catch {
      return null;
    }
  };
  // First visit: Serbian if the browser is set to Serbian, otherwise English
  const first = () => {
    const l = (navigator.language || '').toLowerCase();
    return !/^s[rh]\b/.test(l) ? 'en' : l.includes('cyrl') ? 'sr-Cyrl' : 'sr-Latn';
  };
  let now = chosen() || first(),
    picked = !!chosen();
  root.lang = now;
  const t = (key, ...args) =>
    text(now, Array.isArray(key) ? key.reduce((s, part, i) => s + `{${i - 1}}` + part) : key, args);
  const svg = inner => `<svg viewBox="0 0 44 44" aria-hidden="true">${inner}</svg>`;
  // The three letters, drawn with the same square-cut strokes as the sign-in picture
  const C = y => `<path class="c" d="M28.4 ${y - 6.4}A9 9 0 1 0 28.4 ${y + 6.4}"/>`;
  const LETTERS = {
    en: ['English', svg(C(22))],
    'sr-Latn': ['Srpski (latinica)', svg(C(25) + '<path class="accent" d="M20 11.5L27 4.5"/>')],
    'sr-Cyrl': [
      'Српски (ћирилица)',
      svg(
        '<path class="stem" d="M15 6V34"/><path class="bar" d="M8 12.5H27"/><path class="arch" d="M15 25C15 17 29 16.5 29 25V34"/>',
      ),
    ],
  };
  // Holds room for the same text in the other two languages, so that switching does not move anything (see page.css).
  // give(language) is the text in that language.
  const reserve = (e, give) => LIST.filter(l => l !== now).forEach((l, i) => e.setAttribute('data-w' + i, give(l)));
  function labels() {
    for (const e of document.querySelectorAll('[data-t]')) {
      const args = e.dataset.a ? [e.dataset.a] : []; // data-a fills in {0}, such as the version number
      e.textContent = t(e.dataset.t, ...args);
      if (e.closest('nav')) reserve(e, l => text(l, e.dataset.t, args));
    }
    for (const g of document.querySelectorAll('.lang')) {
      g.setAttribute('aria-label', t('Language'));
      for (const r of g.querySelectorAll('input')) r.checked = r.value === now;
    }
  }
  function set(l, hop) {
    if (!LIST.includes(l)) return;
    picked = true;
    try {
      localStorage.setItem(KEY, l);
    } catch {}
    if (l === now) return;
    const back = LIST.indexOf(l) < LIST.indexOf(now);
    now = l;
    root.lang = l;
    labels();
    if (hop)
      for (const g of document.querySelectorAll('.lang')) {
        g.classList.remove('go', 'back');
        void g.offsetWidth;
        g.classList.add('go');
        g.classList.toggle('back', back);
      }
    document.dispatchEvent(new Event('lang'));
  }
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.lang').forEach((g, n) => {
      g.setAttribute('role', 'radiogroup');
      g.innerHTML =
        '<i></i>' +
        LIST.map(
          l =>
            `<label title="${LETTERS[l][0]}"><input type="radio" name="lang-${n}" value="${l}"><span class="sr" lang="${l}">${LETTERS[l][0]}</span>${LETTERS[l][1]}</label>`,
        ).join('');
      g.addEventListener('change', e => set(e.target.value, true));
    });
    labels();
  });
  addEventListener('storage', e => {
    if (e.key === KEY && e.newValue) set(e.newValue);
  }); // the same site in another tab
  return {
    LIST,
    text,
    t,
    set,
    reserve,
    now: () => now,
    chosen: () => picked,
    error: m => error(now, m),
    locale: () => ({ en: 'en-GB', 'sr-Latn': 'sr-Latn-RS', 'sr-Cyrl': 'sr-Cyrl-RS' })[now],
  };
})(typeof TRANSLATIONS === 'undefined' ? require('../lib/translations') : TRANSLATIONS);
if (typeof module !== 'undefined') module.exports = Lang;
