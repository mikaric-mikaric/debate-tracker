// Shared by every part of the page: the state, the dialog, messages, and talking to the server.
// This file imports nothing, so it is ready before the others run.
// What the page is showing. Each part of the page reads and changes it here.
export const state = {
  tab: 'upload', // most people open the app to add a speech
  config: null,
  me: null,
  teams: [],
  cur: null,
  seq: 0,
  filt: { debates: 'all', materials: 'all' },
  again: null,
  talkAt: null,
};
export const $ = i => document.getElementById(i);
export const tr = Lang.t; // tr`Text ${value}` gives the text in the chosen language; the dictionary is in lang.js
export const dec = s => (Lang.now() === 'en' ? s : s.replace('.', ',')); // decimal comma in Serbian
// Values from the database are only ever set as text, never as HTML
export const el = (t, p = {}, ...k) => {
  const e = Object.assign(document.createElement(t), p);
  e.append(...k.filter(x => x != null));
  return e;
};
let submit = null,
  toastTimer;

export async function api(method, url, data) {
  let r;
  try {
    r = await fetch('/api' + url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(data || {}),
    });
  } catch {
    throw new Error(tr`Could not reach the server. Check your connection and try again.`);
  }
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  if (r.status === 401 && state.me) {
    state.me = null;
    state.cur = null;
    if ($('dlg').open) $('dlg').close();
    document.dispatchEvent(new CustomEvent('signed-out'));
  } // auth.js shows the sign-in page
  throw Object.assign(new Error(Lang.error(j.error || tr`Something went wrong.`)), { status: r.status });
}
export function toast(m, undo) {
  clearTimeout(toastTimer);
  $('tmsg').textContent = m;
  $('undo').hidden = !undo;
  $('undo').onclick = () => {
    $('toast').hidden = true;
    undo();
  };
  $('toast').hidden = false;
  toastTimer = setTimeout(() => ($('toast').hidden = true), 8000);
}

/* ---------- dialog: fields are [name, label, type, value], type is text, url, email, date, area, password, an option list, or 'teams' ---------- */
export function dialog(title, fields, fn, o = {}) {
  submit = async () => {
    const v = {};
    for (const [n, , t] of fields)
      v[n] =
        t === 'teams' ? [...$('fields').querySelectorAll('[data-team]:checked')].map(c => +c.value) : $('f-' + n).value;
    await fn(v);
  };
  $('dt').textContent = title;
  $('dtext').textContent = o.text || '';
  $('dtext').hidden = !o.text;
  $('err').textContent = '';
  $('save').textContent = o.button || tr`Save`;
  $('cancel').hidden = !!o.single;
  $('fields').replaceChildren(
    ...fields.map(([n, label, t, value]) => {
      if (t === 'teams')
        return el(
          'fieldset',
          {},
          el('legend', { textContent: label }),
          ...state.teams
            .filter(x => x.manage)
            .map(x => {
              const c = el('input', { type: 'checkbox', value: x.id, checked: x.id === value });
              c.dataset.team = '';
              return el('label', {}, c, x.name);
            }),
        );
      if (t?.suggest) {
        // type freely, or pick from a list that also matches what is typed
        const i = el('input', { type: 'text', id: 'f-' + n, autocomplete: 'off', spellcheck: false }),
          list = el('datalist', { id: 'l-' + n }, ...t.suggest.map(value => el('option', { value })));
        i.setAttribute('list', 'l-' + n);
        if (value != null) i.value = value;
        return el('label', {}, label, i, list);
      }
      const i = Array.isArray(t)
        ? el('select', {}, ...t.map(([value, textContent]) => el('option', { value, textContent })))
        : t === 'area'
          ? el('textarea', { rows: 3 })
          : el('input', {
              type: t === 'password' || t === 'date' ? t : 'text',
              inputMode: t === 'url' || t === 'email' ? t : 'text',
              autocomplete: t === 'password' ? (n === 'current' ? 'current-password' : 'new-password') : 'off',
            });
      i.id = 'f-' + n;
      if (value != null) i.value = value;
      return el('label', {}, label, i);
    }),
  );
  if (!$('dlg').open) $('dlg').showModal();
  ($('fields').querySelector('input,textarea,select') || $('save')).focus();
}
$('form').onsubmit = async e => {
  e.preventDefault();
  if ($('save').disabled) return;
  const fn = submit;
  $('save').disabled = true;
  $('err').textContent = '';
  try {
    await fn();
    if (submit === fn) $('dlg').close();
  } catch (x) {
    $('err').textContent = x.message;
  } finally {
    $('save').disabled = false;
  }
};
$('cancel').onclick = () => $('dlg').close();
$('dlg').addEventListener('close', () => {
  submit = null;
  $('fields').replaceChildren();
  $('dtext').textContent = '';
});
export const confirmDelete = (title, text, fn) => dialog(title, [], fn, { text, button: tr`Delete` });

/* ---------- team page ---------- */
export const nice = v => {
  const [y, m, d] = v.split('-');
  return new Date(y, m - 1, d).toLocaleDateString(Lang.locale(), { day: 'numeric', month: 'short', year: 'numeric' });
};
export const today = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};
export const you = p => p.name + (p.id === state.me.id ? ' ' + tr`(you)` : '');
// On a team page, its two speakers see "You" and "Partner" in place of their names (the user's choice).
// A coach or admin sees names. Speakers who have left the team keep their names.
const mates = () => state.cur?.speakers || [];
const speaking = p => mates().some(s => s.id === state.me.id) && mates().some(s => s.id === p.id);
export const label = p => (speaking(p) ? (p.id === state.me.id ? tr`You` : tr`Partner`) : you(p));
// A first name, or the whole name when both speakers share the first name
export const firstName = p => {
  const f = n => n.trim().split(/\s+/)[0];
  return mates().filter(s => f(s.name) === f(p.name)).length > 1 ? p.name : f(p.name);
};
// Short forms: "You" and "Partner" for the speakers, first names for others
export const short = p => (speaking(p) ? label(p) : firstName(p));
// The same inside a sentence: "you", "your partner", or the first name
export const word = p => (speaking(p) ? (p.id === state.me.id ? tr`you` : tr`your partner`) : firstName(p));
export const and = () => ' ' + tr('and') + ' ';
export const ms = d => Date.parse(d + 'T00:00:00Z');
