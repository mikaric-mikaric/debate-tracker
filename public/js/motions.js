// The Motions tab: motions from one origin at a time (Debate Directory, the team's bank from the coach, or the motions of
// speeches). Everyone filters them, searches them and picks one at random, or a tough one, to prepare against a countdown.
// Each pupil marks the motions they practised. In the bank, the coach adds, imports, changes and deletes motions.
import {
  state,
  $,
  api,
  confirmDelete,
  deleteButton,
  dialog,
  editButton,
  el,
  nice,
  pad,
  teamField,
  toast,
  tr,
  withTeams,
} from './core.js';
import { route } from './main.js';
import { ticks } from './ticks.js';

const PAGE = 100; // motions shown at first, and added by Show more
const PREP = [15, 30]; // minutes of preparation to choose from
// What the reader chose on this tab. It stays while they look at other tabs, and starts again in another team.
const at = {
  team: null,
  origin: 'dd', // 'dd' (Debate Directory), 'bank' (from the coach) or 'speeches'
  dd: { status: '', types: [], total: 0, items: [], built: '', type: '', asked: 0 }, // Debate Directory, a page at a time
  sp: null, // the motions of speeches, once loaded
  weak: null, // { types, categories, why }: the reader's weak motion types, for Tough motion
  cat: '',
  level: '',
  format: '',
  q: '',
  limit: PAGE,
  shown: null, // the motion picked at random, or chosen with Prepare: { bank: id } or { m: motion from another origin }
  mins: PREP[0],
  ran: 0, // milliseconds of the countdown already used before the last start
  since: null, // when the countdown last started; null while it is stopped
  tick: null,
  slides: new Set(), // the info slides the reader unfolded
  rows: new Set(), // in a group, the motions whose ticks the coach unfolded
};

/* ---------- names ---------- */
const categoryName = c =>
  ({
    economics: tr`Economics`,
    politics: tr`Politics`,
    ir: tr`International relations`,
    philosophy: tr`Philosophy`,
    ethics: tr`Ethics`,
    social: tr`Social policy`,
    science: tr`Science and technology`,
    education: tr`Education`,
    gender: tr`Gender`,
    religion: tr`Religion`,
    environment: tr`Environment`,
    culture: tr`Culture and media`,
    law: tr`Law and justice`,
    sport: tr`Sport`,
    other: tr`Other`,
  })[c] || c;
const levelName = l => ({ novice: tr`Novice`, intermediate: tr`Intermediate`, open: tr`Open level` })[l] || l;
const formatName = f => (f === 'any' ? tr`Any format` : f); // BP, WSDC and the others are the same in every language
const choices = (list, name) => list.map(v => [v, name(v)]);
const categories = () => choices(Rules.MOTION.categories, categoryName),
  levels = () => choices(Rules.MOTION.levels, levelName),
  formats = () => choices(Rules.MOTION.formats, formatName);
const meta = m =>
  [categoryName(m.category), levelName(m.level), formatName(m.format), m.source].filter(Boolean).join(' · ');

/* ---------- the list ---------- */
const lower = s => s.toLocaleLowerCase();
// A motion from Debate Directory or a speech: its tournament, round, date and motion types
const extMeta = m =>
  [m.tournament, m.round, m.date ? nice(m.date) : '', (m.types || []).join(', ')].filter(Boolean).join(' · ');
// A short, steady name for a motion's buttons, from its text
const idOf = key => {
  let h = 5381;
  for (const c of key) h = (h * 33) ^ c.charCodeAt(0);
  return (h >>> 0).toString(36);
};
function spFiltered() {
  const q = lower(at.q.trim());
  return (at.sp || []).filter(
    m =>
      (!at.dd.type || m.types.includes(at.dd.type)) && (!q || [m.text, m.tournament].some(t => lower(t).includes(q))),
  );
}
function filtered() {
  const q = lower(at.q.trim());
  return state.cur.motions.filter(
    m =>
      (!at.cat || m.category === at.cat) &&
      (!at.level || m.level === at.level) &&
      (!at.format || m.format === at.format) &&
      (!q || [m.text, m.info, m.source].some(t => lower(t).includes(q))),
  );
}
const practised = m =>
  ticks({
    id: 'mp' + m.id,
    done: m.practised,
    put: (s, date) => api('PUT', `/motions/${m.id}/practised/${s.id}`, { date }),
    said: (s, mine) => (mine ? tr`Marked as practised.` : tr`Marked as practised for ${s.name}.`),
    on: on => tr`Practised ${nice(on)}`,
    off: tr`Not practised`,
    count: (got, of) => tr`Practised by ${got} of ${of}`,
    opened: at.rows,
  });
// The same for a motion from Debate Directory or a speech, kept by its text. The mark is changed here too, so the list
// shows it at once without loading the motions again.
const extPractised = m =>
  ticks({
    id: 'xp' + idOf(m.key),
    done: m.practised,
    put: async (s, date) => {
      await api('PUT', `/teams/${state.cur.id}/motion-marks/${s.id}`, { text: m.text, date });
      m.practised = { ...m.practised };
      if (date) m.practised[s.id] = date;
      else delete m.practised[s.id];
    },
    said: (s, mine) => (mine ? tr`Marked as practised.` : tr`Marked as practised for ${s.name}.`),
    on: on => tr`Practised ${nice(on)}`,
    off: tr`Not practised`,
    count: (got, of) => tr`Practised by ${got} of ${of}`,
    opened: at.rows,
  });
function slide(m, open, onToggle) {
  if (!m.info) return null;
  const d = el(
    'details',
    { className: 'm-slide', open },
    el('summary', { textContent: tr`Info slide` }),
    el('p', { className: 'note', textContent: m.info }),
  );
  if (onToggle) d.ontoggle = () => onToggle(d.open);
  return d;
}
const allDone = m => state.cur.speakers.length && state.cur.speakers.every(s => m.practised[s.id]);
function row(m) {
  const manage = state.cur.manage;
  return el(
    'li',
    { className: allDone(m) ? 'done' : '' },
    el('b', { textContent: m.text }),
    el('p', { className: 'soft', textContent: meta(m) }),
    slide(m, at.slides.has(m.id), open => (open ? at.slides.add(m.id) : at.slides.delete(m.id))),
    ...practised(m),
    el(
      'div',
      { className: 'acts' },
      el('button', {
        className: 'mini',
        id: 'mo-' + m.id,
        textContent: tr`Prepare`,
        ariaLabel: tr`Prepare ${m.text}`,
        onclick: () => show({ bank: m.id }),
      }),
      manage ? editButton('me-' + m.id, m.text, () => editMotion(m)) : null,
      manage
        ? deleteButton('mx-' + m.id, m.text, () =>
            confirmDelete(
              tr`Delete motion?`,
              tr`"${m.text}" and its practised marks will be deleted. This cannot be undone.`,
              async () => {
                await api('DELETE', '/motions/' + m.id);
                await route();
              },
            ),
          )
        : null,
    ),
  );
}
function extRow(m) {
  return el(
    'li',
    { className: allDone(m) ? 'done' : '' },
    el('b', { textContent: m.text }),
    el('p', { className: 'soft', textContent: extMeta(m) }),
    ...extPractised(m),
    el(
      'div',
      { className: 'acts' },
      el('button', {
        className: 'mini',
        id: 'mo-x' + idOf(m.key),
        textContent: tr`Prepare`,
        ariaLabel: tr`Prepare ${m.text}`,
        onclick: () => show({ m }),
      }),
    ),
  );
}

/* ---------- where the motions come from ---------- */
async function loadDd(more) {
  const team = state.cur.id,
    asked = ++at.dd.asked,
    q = new URLSearchParams({ q: at.q, type: at.dd.type, offset: more ? at.dd.items.length : 0 });
  try {
    const r = await api('GET', `/teams/${team}/dd-motions?${q}`);
    if (asked !== at.dd.asked || team !== state.cur?.id) return; // a newer search, or another team, came first
    Object.assign(at.dd, {
      status: r.state,
      types: r.types,
      total: r.total,
      built: r.built || '',
      items: more ? [...at.dd.items, ...r.motions] : r.motions,
    });
    if (r.state === 'pending') setTimeout(() => at.origin === 'dd' && state.tab === 'motions' && loadDd(), 5000);
  } catch (e) {
    toast(e.message);
  }
  if ($('motions') && !$('motions').hidden) {
    if (at.origin === 'dd' && $('m-type') && $('m-type').options.length !== at.dd.types.length + 1)
      $('motions').key = null; // the motion types arrived, so the filter is drawn again
    drawMotions();
  }
}
async function loadSp() {
  const team = state.cur.id;
  try {
    const r = await api('GET', `/teams/${team}/speech-motions`);
    if (team !== state.cur?.id) return;
    at.sp = r.motions;
    $('motions').key = null;
    drawMotions();
  } catch (e) {
    toast(e.message);
  }
}
async function loadWeak() {
  const team = state.cur.id;
  try {
    const r = await api('GET', `/teams/${team}/weak-types`);
    if (team !== state.cur?.id) return;
    at.weak = r;
    drawTough();
  } catch {}
}
let typing = null; // a search waits for a short pause in typing before it asks the server
const search = () => {
  at.limit = PAGE;
  if (at.origin !== 'dd') return drawList();
  clearTimeout(typing);
  typing = setTimeout(() => loadDd(), 300);
};

/* ---------- a motion at random or a tough one, and the preparation countdown ---------- */
const shownKey = () => (at.shown?.bank != null ? 'b' + at.shown.bank : at.shown?.m ? at.shown.m.key : '');
// Motions of the reader's weak types in a list from the page (the bank by category, speeches by motion type)
const tough = list =>
  at.origin === 'bank'
    ? list.filter(m => at.weak.categories.includes(m.category))
    : list.filter(m => m.types.some(t => at.weak.types.includes(t)));
async function pick(hard) {
  if (hard && at.weak?.why !== '') return;
  if (at.origin === 'dd') {
    const q = new URLSearchParams({ q: at.q, type: at.dd.type, not: at.shown?.m?.key || '', tough: hard ? '1' : '' });
    try {
      const r = await api('GET', `/teams/${state.cur.id}/dd-motions/pick?${q}`);
      if (!r.motion) return toast(hard ? tr`No motions of your weak types match.` : tr`No motions match.`);
      show({ m: r.motion });
    } catch (e) {
      toast(e.message);
    }
    return;
  }
  let list = at.origin === 'bank' ? filtered() : spFiltered();
  if (hard) list = tough(list);
  const key = m => (at.origin === 'bank' ? 'b' + m.id : m.key),
    from = list.length > 1 ? list.filter(m => key(m) !== shownKey()) : list; // never the same one twice in a row
  if (!from.length) return toast(hard ? tr`No motions of your weak types match.` : tr`No motions match.`);
  const m = from[Math.floor(Math.random() * from.length)];
  show(at.origin === 'bank' ? { bank: m.id } : { m });
}
function show(what) {
  at.shown = what;
  reset();
  drawShown(true);
  $('m-shown')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('m-shown-close')?.focus({ preventScroll: true });
}
// The time left is worked out from the clock each time, so a busy or sleeping tab does not slow the countdown
const left = () => Math.max(0, at.mins * 60000 - at.ran - (at.since == null ? 0 : Date.now() - at.since));
function stop() {
  clearInterval(at.tick);
  at.tick = null;
}
function start() {
  if (!left()) return;
  at.since = Date.now();
  stop();
  at.tick = setInterval(clock, 250);
  clock();
}
function pause() {
  at.ran += Date.now() - at.since;
  at.since = null;
  stop();
  clock();
}
function reset() {
  at.ran = 0;
  at.since = null;
  stop();
  clock();
}
function clock() {
  const ms = left();
  if (!ms && at.since != null) {
    at.ran = at.mins * 60000;
    at.since = null;
    stop();
  }
  const s = Math.ceil(ms / 1000),
    face = $('m-clock');
  if (!face) return;
  face.textContent = `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  face.classList.toggle('up', !ms);
  const running = at.since != null;
  $('m-run').textContent = running ? tr`Pause` : at.ran ? tr`Resume` : tr`Start`;
  $('m-run').disabled = !ms;
  $('m-reset').disabled = !at.ran && !running;
  const status = !ms ? tr`Time is up.` : '';
  if ($('m-status').textContent !== status) $('m-status').textContent = status; // read out once, when time is up
}
function drawShown(force) {
  const box = $('m-shown'),
    bank = at.shown?.bank != null,
    m = bank ? state.cur.motions.find(x => x.id === at.shown.bank) : at.shown?.m;
  if (!m) {
    if (at.shown != null) {
      at.shown = null; // deleted
      reset();
    }
    box.hidden = true;
    box.replaceChildren();
    box.sig = null;
    return;
  }
  const sig = JSON.stringify([{ ...m, practised: null }, at.mins, Lang.now()]); // a new tick does not draw it again
  if (!force && box.sig === sig) return;
  box.sig = sig;
  box.hidden = false;
  box.replaceChildren(
    ...[
      el(
        'div',
        { className: 'row' },
        el('p', { className: 'soft', textContent: bank ? meta(m) : extMeta(m) }),
        el('button', {
          className: 'mini',
          id: 'm-shown-close',
          textContent: tr`Close`,
          onclick: () => {
            at.shown = null;
            reset();
            drawShown();
            $('m-pick')?.focus();
          },
        }),
      ),
      el('h3', { id: 'm-shown-text', textContent: m.text }),
      m.info ? el('p', { className: 'm-info', textContent: m.info }) : null,
      el(
        'div',
        { className: 'm-prep' },
        el(
          'div',
          { className: 'tabs', role: 'group', ariaLabel: tr`Preparation time` },
          ...PREP.map(n =>
            el('button', {
              id: 'm-mins-' + n,
              textContent: tr`${n} minutes`,
              ariaPressed: String(n === at.mins),
              onclick: () => {
                at.mins = n;
                reset();
                drawShown(true);
                $('m-mins-' + n)?.focus();
              },
            }),
          ),
        ),
        el('p', { className: 'm-clock', id: 'm-clock', role: 'timer' }),
        el(
          'div',
          {},
          el('button', {
            className: 'main',
            id: 'm-run',
            onclick: () => (at.since == null ? start() : pause()),
          }),
          el('button', { className: 'mini', id: 'm-reset', textContent: tr`Reset`, onclick: reset }),
        ),
        el('p', { id: 'm-status', role: 'status' }),
      ),
    ].filter(Boolean),
  );
  clock();
}

/* ---------- the tab ---------- */
const ORIGINS = () => [
  ['dd', tr`Debate Directory`],
  ['bank', state.cur.manage ? tr`Team bank` : tr`From your coach`],
  ['speeches', state.cur.manage ? tr`Team speeches` : tr`My speeches`],
];
// Tough motion is there for everyone. It works once Debate Directory shows a motion type below expectation; its tooltip
// says what it does, or why it does not work yet.
function drawTough() {
  const b = $('m-tough');
  if (!b) return;
  const w = at.weak,
    coach = state.cur.manage,
    off = !w || w.why !== '';
  const tip = !w
    ? tr`Looking up your Debate Directory record…`
    : w.why === 'none'
      ? coach
        ? tr`Not available: no pupil in this team has a Debate Directory record with enough rounds per motion type. It gives a motion of a type the team scores below expectation in.`
        : tr`Not available: it needs your Debate Directory record (see Competition record), with at least 5 rounds in a motion type. It gives a motion of a type you score below expectation in.`
      : w.why === 'strong'
        ? coach
          ? tr`Not available: on Debate Directory, the team scores at or above expectation in every motion type.`
          : tr`Not available: on Debate Directory, you score at or above expectation in every motion type.`
        : coach
          ? tr`A motion of a type where the team's pupils score below expectation on Debate Directory, on average: ${w.types.join(', ')}. It picks from the motions shown.`
          : tr`A motion of a type where you score below expectation on Debate Directory: ${w.types.join(', ')}. It picks from the motions shown.`;
  b.title = tip;
  b.ariaDisabled = String(off); // still focusable, so the reason can be read
  b.classList.toggle('off', off);
  b.ariaDescription = tip;
}
function shellOf() {
  const manage = state.cur.manage,
    o = at.origin;
  // The label names the filter, read out before what is chosen: "Category, All categories"
  const choose = (id, name, all, list, get, set) => {
    const s = el(
      'select',
      { id },
      el('option', { value: '', textContent: all }),
      ...list.map(([value, textContent]) => el('option', { value, textContent })),
    );
    s.value = get();
    s.onchange = () => {
      set(s.value);
      at.limit = PAGE;
      if (o === 'dd') loadDd();
      else drawList();
    };
    return el('label', {}, el('span', { className: 'sr', textContent: name }), s);
  };
  const bankFilter = (id, name, all, list, key) =>
    choose(
      id,
      name,
      all,
      list,
      () => at[key],
      v => (at[key] = v),
    );
  const origin = el(
    'select',
    { id: 'm-origin' },
    ...ORIGINS().map(([value, textContent]) => el('option', { value, textContent })),
    // debatedata.io: there is no way to get its motions yet
    el('option', { value: 'debatedata', textContent: tr`debatedata.io (not available yet)`, disabled: true }),
  );
  origin.value = o;
  origin.onchange = () => {
    at.origin = origin.value;
    at.limit = PAGE;
    at.dd.type = '';
    $('motions').key = null;
    drawMotions();
    if (at.origin === 'dd') loadDd();
    if (at.origin === 'speeches') loadSp();
    $('m-origin')?.focus();
  };
  const types = (o === 'dd' ? at.dd.types : [...new Set((at.sp || []).flatMap(m => m.types))].sort()).map(t => [t, t]);
  const box = el('input', {
    type: 'search',
    id: 'm-q',
    autocomplete: 'off',
    value: at.q,
    placeholder: tr`Search motions`,
  });
  box.oninput = () => {
    at.q = box.value;
    search();
  };
  const intro =
    o === 'dd'
      ? tr`Motions from tournaments on Debate Directory, newest first. The list is downloaded again about once a week.`
      : o === 'speeches'
        ? manage
          ? tr`Motions from the speeches of this team's pupils.`
          : tr`Motions from your own speeches.`
        : manage
          ? tr`Motions for practice, with their info slides. Everyone here sees them, and each pupil marks the ones they practised.`
          : tr`Motions from your coach. Pick one at random, prepare it against the clock, then mark it as practised.`;
  $('motions').replaceChildren(
    el(
      'div',
      { className: 'row' },
      el('h2', { textContent: tr`Motions` }),
      manage && o === 'bank'
        ? el(
            'div',
            { className: 'm-add' },
            el('button', {
              className: 'main',
              id: 'add-motion',
              textContent: tr`Add motion`,
              onclick: () => editMotion(),
            }),
            el('button', { className: 'mini', id: 'import-motions', textContent: tr`Import`, onclick: importMotions }),
          )
        : null,
    ),
    el('p', { className: 'soft', textContent: intro }),
    el(
      'form',
      { className: 'm-filters', role: 'search', ariaLabel: tr`Filter motions`, onsubmit: e => e.preventDefault() },
      el('label', { className: 'm-origin' }, el('span', { textContent: tr`Origin` }), origin),
      ...(o === 'bank'
        ? [
            bankFilter('m-cat', tr`Category`, tr`All categories`, categories(), 'cat'),
            bankFilter('m-level', tr`Level`, tr`All levels`, levels(), 'level'),
            bankFilter('m-format', tr`Format`, tr`All formats`, formats(), 'format'),
          ]
        : [
            choose(
              'm-type',
              tr`Motion type`,
              tr`All motion types`,
              types,
              () => at.dd.type,
              v => (at.dd.type = v),
            ),
          ]),
      el('label', {}, el('span', { className: 'sr', textContent: tr`Search motions` }), box),
    ),
    el(
      'div',
      { className: 'row m-bar' },
      el(
        'div',
        { className: 'm-picks' },
        el('button', { className: 'main', id: 'm-pick', textContent: tr`Random motion`, onclick: () => pick(false) }),
        el('button', { className: 'mini', id: 'm-tough', textContent: tr`Tough motion`, onclick: () => pick(true) }),
      ),
      el('p', { className: 'soft', id: 'm-count' }),
    ),
    el('section', { className: 'm-shown', id: 'm-shown', ariaLabel: tr`Motion to prepare`, hidden: true }),
    el('ul', { className: 'motions', id: 'm-list' }),
    el('button', {
      className: 'mini',
      id: 'm-more',
      textContent: tr`Show more`,
      onclick: () => {
        if (at.origin === 'dd') return loadDd(true);
        at.limit += PAGE;
        drawList();
      },
    }),
  );
  drawTough();
}
// What the list says when it is empty, for each origin
function emptyText(o, any) {
  if (any) return tr`No motions match.`;
  if (o === 'dd')
    return at.dd.status === 'off'
      ? tr`Debate Directory is turned off on this site.`
      : at.dd.status === 'failed'
        ? tr`Debate Directory's motions could not be downloaded. Try again later.`
        : tr`Downloading Debate Directory's motions. The first time takes up to a minute.`;
  if (o === 'speeches')
    return at.sp == null
      ? tr`Loading…`
      : state.cur.manage
        ? tr`No speech in this team has a motion yet.`
        : tr`None of your speeches has a motion yet. Add it in the speech's details.`;
  return state.cur.manage
    ? tr`No motions yet. Add them one by one, or import a list.`
    : tr`No motions yet. Your coach adds them.`;
}
function drawList() {
  const o = at.origin,
    manage = state.cur.manage;
  let shown, total, any, more, make;
  if (o === 'dd') {
    shown = at.dd.items;
    total = at.dd.total;
    any = at.dd.status === 'ready';
    more = shown.length < total;
    make = extRow;
  } else if (o === 'speeches') {
    const list = spFiltered();
    shown = list.slice(0, at.limit);
    total = list.length;
    any = !!at.sp?.length;
    more = list.length > at.limit;
    make = extRow;
  } else {
    const list = filtered();
    shown = list.slice(0, at.limit);
    total = list.length;
    any = !!state.cur.motions.length;
    more = list.length > at.limit;
    make = row;
  }
  const all = o === 'bank' ? state.cur.motions.length : o === 'speeches' ? at.sp?.length || 0 : null;
  const count = !any ? '' : all == null ? tr`${total} motions` : tr`Showing ${total} of ${all}`;
  if ($('m-count').textContent !== count) $('m-count').textContent = count;
  $('m-pick').disabled = !total;
  $('m-more').hidden = !more;
  const sig = JSON.stringify([o, shown, state.cur.speakers, manage, Lang.now()]),
    ul = $('m-list');
  if (ul.sig === sig) return;
  ul.sig = sig;
  const focus = ul.contains(document.activeElement) ? document.activeElement.id : '';
  ul.replaceChildren(
    ...(shown.length ? shown.map(make) : [el('li', { className: 'none', textContent: emptyText(o, any) })]),
  );
  if (focus) $(focus)?.focus({ preventScroll: true });
}
export function drawMotions() {
  if (!state.cur.motions) return; // still loading
  if (at.team !== state.cur.id) {
    // Another team: its own choices, and no countdown left running. Debate Directory stays the first origin shown.
    Object.assign(at, {
      team: state.cur.id,
      origin: 'dd',
      cat: '',
      level: '',
      format: '',
      q: '',
      limit: PAGE,
      shown: null,
      sp: null,
      weak: null,
    });
    Object.assign(at.dd, { status: '', items: [], total: 0, type: '' });
    at.slides.clear();
    at.rows.clear();
    reset();
    $('motions').key = null;
    loadWeak();
    loadDd();
  }
  const key = JSON.stringify([state.cur.id, state.cur.manage, at.origin, Lang.now()]);
  if ($('motions').key !== key) {
    $('motions').key = key;
    shellOf();
  }
  drawList();
  drawShown();
}

/* ---------- adding and changing motions ---------- */
const details = m => [
  ['category', tr`Category`, categories(), m?.category || 'other'],
  ['level', tr`Level`, levels(), m?.level || 'open'],
  ['format', tr`Format`, formats(), m?.format || 'any'],
];
const editMotion = m =>
  dialog(
    m ? tr`Edit motion` : tr`Add motion`,
    [
      ['text', tr`Motion`, 'area', m?.text],
      ['info', tr`Info slide (optional)`, 'area', m?.info],
      ...details(m),
      ['source', tr`Source, such as a tournament and round (optional)`, 'text', m?.source],
      ...(m ? [] : teamField()),
    ],
    async v => {
      await (m ? api('PATCH', '/motions/' + m.id, v) : api('POST', '/motions', withTeams(v)));
      await route();
    },
  );
function importMotions() {
  dialog(
    tr`Import motions`,
    [
      ['lines', tr`Motions, one per line`, 'area', ''],
      ...details(),
      ['source', tr`Source, such as a tournament and round (optional)`, 'text', ''],
      ...teamField(),
    ],
    async v => {
      const r = await api('POST', '/motions/import', withTeams(v));
      await route();
      toast(r.skipped ? tr`${r.added} added, ${r.skipped} skipped as already there.` : tr`${r.added} added.`);
    },
    {
      text: tr`Paste up to ${Rules.MOTION.import} motions, one per line. They all get the same category, level and format. Empty lines, and motions already in the bank, are skipped.`,
      button: tr`Import`,
    },
  );
  $('f-lines').rows = 10;
}
