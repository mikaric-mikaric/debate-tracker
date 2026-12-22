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
  toastTimer,
  opener = null, // what had focus when the dialog opened, and the part of the page it was in
  home = null;
// Settings kept in this browser, like the theme. A browser that blocks storage simply does not keep them.
export const kept = {
  get: k => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      if (v == null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {}
  },
};

export async function api(method, url, data) {
  let r;
  try {
    // A file (a recording, a reference file) goes as it is; everything else as JSON
    const file = data instanceof Blob;
    r = await fetch('/api' + url, {
      method,
      headers: { 'Content-Type': file ? 'application/octet-stream' : 'application/json' },
      body: method === 'GET' ? undefined : file ? data : JSON.stringify(data || {}),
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

export async function copyText(text, said) {
  try {
    await navigator.clipboard.writeText(text);
    toast(said);
  } catch {
    toast(tr`Copying is blocked here. Select the text and copy it yourself.`);
  }
}

/* ---------- adding the same thing to several teams ---------- */
// The teams (and, except for skills, groups) that the reader runs
const runs = skills => state.teams.filter(t => t.manage && !(skills && t.kind === 'group'));
// Ticked boxes, one for each of them; the open team is ticked at first
export const teamBoxes = (skills, id) =>
  runs(skills).length < 2
    ? null
    : el(
        'fieldset',
        { id },
        el('legend', {
          textContent:
            skills || !runs().some(t => t.kind === 'group')
              ? tr`Add to these teams`
              : tr`Add to these teams and groups`,
        }),
        ...runs(skills).map(x => {
          const c = el('input', { type: 'checkbox', value: x.id, checked: x.id === state.cur?.id });
          c.dataset.team = '';
          return el('label', {}, c, x.kind === 'group' ? tr`${x.name} (group)` : x.name);
        }),
      );
export const ticked = box => [...box.querySelectorAll('[data-team]:checked')].map(c => +c.value);
// A dialog field for them, when the reader runs more than one
export const teamField = skills => (runs(skills).length > 1 ? [['teams', '', skills ? 'only-teams' : 'teams']] : []);
export const withTeams = v => ({ ...v, teams: v.teams || [state.cur.id] });

/* ---------- dialog: fields are [name, label, type, value], type is text, url, email, date, area, password, an option list,
'teams' (the teams and groups the reader runs) or 'only-teams' (without groups, for skills) ---------- */
const picksTeams = t => t === 'teams' || t === 'only-teams';
export function dialog(title, fields, fn, o = {}) {
  submit = async () => {
    const v = {};
    for (const [n, , t] of fields) v[n] = picksTeams(t) ? ticked($('fields')) : $('f-' + n).value;
    await fn(v);
  };
  if (!$('dlg').open) {
    opener = document.activeElement === document.body ? null : document.activeElement;
    home = opener?.closest('section, main, header'); // found now, while the opener is still in the page
  }
  $('dt').textContent = title;
  $('dtext').textContent = o.text || '';
  $('dtext').hidden = !o.text;
  $('err').textContent = '';
  $('save').textContent = o.button || tr`Save`;
  $('cancel').hidden = !!o.single;
  $('fields').replaceChildren(
    ...fields.map(([n, label, t, value]) => {
      if (picksTeams(t)) return teamBoxes(t === 'only-teams', 'f-' + n);
      if (typeof t === 'function') return t('f-' + n, value); // a field that draws itself, such as the Markdown editor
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
          ? el('textarea', { rows: /^(emails|speakers)$/.test(n) ? 6 : 3 }) // lists of pupils get more room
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
  const o = opener,
    part = home;
  opener = home = null;
  // The browser gives focus back to what opened the dialog. When that was drawn again or deleted meanwhile,
  // focus goes to the same button drawn again, else to the first button where it was, else to the page's heading.
  setTimeout(() => {
    const a = document.activeElement;
    if (a && a !== document.body && a.isConnected && !$('dlg').contains(a)) return;
    const to =
      (o?.isConnected && o) ||
      (o?.id && $(o.id)) ||
      (part?.isConnected && part.querySelector('button:not([disabled]), a[href], input, select, textarea'));
    if (to) return to.focus();
    const h = $('view').querySelector('h1, h2');
    if (h) {
      h.tabIndex = -1;
      h.focus();
    }
  });
});
export const confirmDelete = (title, text, fn) => dialog(title, [], fn, { text, button: tr`Delete` });
// Edit and Delete beside one thing in a list. What they act on is in their names, for screen readers: "Edit: THW ban zoos".
export const editButton = (id, what, onclick, ariaLabel = tr`Edit ${what}`) =>
  el('button', { className: 'mini ed', id, textContent: tr`Edit`, ariaLabel, onclick });
export const deleteButton = (id, what, onclick, ariaLabel = tr`Delete ${what}`) =>
  el('button', { className: 'mini', id, textContent: tr`Delete`, ariaLabel, onclick });

/* ---------- dates ---------- */
const DAY = { day: 'numeric', month: 'short', year: 'numeric' };
export const pad = n => String(n).padStart(2, '0');
// "21 Dec 2026", from a day (2026-12-21) or a moment (milliseconds)
export const nice = v => {
  const [y, m, d] = v.split('-');
  return new Date(y, m - 1, d).toLocaleDateString(Lang.locale(), DAY);
};
export const dayOf = ms => new Date(ms).toLocaleDateString(Lang.locale(), DAY);
// "21 Dec 2026, 18:30"
export const dateTime = ms =>
  new Date(ms).toLocaleString(Lang.locale(), { ...DAY, hour: '2-digit', minute: '2-digit' });
export const today = () => {
  const d = new Date();
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
};

/* ---------- people on a team page ---------- */
export const you = p => p.name + (p.id === state.me.id ? ' ' + tr`(you)` : '');
// On a team page, its speakers see "You" in place of their own name. In a team of two, the other one is "Partner" (the user's choice);
// in a larger team, the others keep their names. A coach or admin sees names. Speakers who have left the team keep their names.
const mates = () => state.cur?.speakers || [];
const inside = () => mates().some(s => s.id === state.me.id);
export const pair = () => mates().length === 2 && inside(); // the reader is one of a team's two speakers
const speaking = p => inside() && mates().some(s => s.id === p.id) && (p.id === state.me.id || pair());
export const label = p => (speaking(p) ? (p.id === state.me.id ? tr`You` : tr`Partner`) : you(p));
// A group's students; everyone else is in a team
export const isGroup = () => state.cur?.kind === 'group';
// A first name, or the whole name when two speakers share the first name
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
