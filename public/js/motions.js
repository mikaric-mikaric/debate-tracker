// The Motions tab: the team's motion bank. Everyone filters it, searches it and picks a motion at random to prepare against
// a countdown. Each pupil marks the motions they practised. The coach adds, imports, changes and deletes motions.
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
  cat: '',
  level: '',
  format: '',
  q: '',
  limit: PAGE,
  shown: null, // the motion picked at random, or chosen with Prepare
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
function row(m) {
  const manage = state.cur.manage;
  return el(
    'li',
    { className: state.cur.speakers.length && state.cur.speakers.every(s => m.practised[s.id]) ? 'done' : '' },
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
        onclick: () => show(m.id),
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

/* ---------- a motion at random, and the preparation countdown ---------- */
function pickRandom() {
  const list = filtered(),
    from = list.length > 1 ? list.filter(m => m.id !== at.shown) : list; // never the same one twice in a row
  if (!from.length) return;
  show(from[Math.floor(Math.random() * from.length)].id);
}
function show(id) {
  at.shown = id;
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
    m = state.cur.motions.find(x => x.id === at.shown);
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
        el('p', { className: 'soft', textContent: meta(m) }),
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
function shellOf() {
  const manage = state.cur.manage;
  // The label names the filter, read out before what is chosen: "Category, All categories"
  const choose = (id, name, all, list, key) => {
    const s = el(
      'select',
      { id },
      el('option', { value: '', textContent: all }),
      ...list.map(([value, textContent]) => el('option', { value, textContent })),
    );
    s.value = at[key];
    s.onchange = () => {
      at[key] = s.value;
      at.limit = PAGE;
      drawList();
    };
    return el('label', {}, el('span', { className: 'sr', textContent: name }), s);
  };
  const search = el('input', {
    type: 'search',
    id: 'm-q',
    autocomplete: 'off',
    value: at.q,
    placeholder: tr`Search motions`,
  });
  search.oninput = () => {
    at.q = search.value;
    at.limit = PAGE;
    drawList();
  };
  $('motions').replaceChildren(
    el(
      'div',
      { className: 'row' },
      el('h2', { textContent: tr`Motions` }),
      manage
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
    el('p', {
      className: 'soft',
      textContent: manage
        ? tr`Motions for practice, with their info slides. Everyone here sees them, and each pupil marks the ones they practised.`
        : tr`Motions from your coach. Pick one at random, prepare it against the clock, then mark it as practised.`,
    }),
    el(
      'form',
      { className: 'm-filters', role: 'search', ariaLabel: tr`Filter motions`, onsubmit: e => e.preventDefault() },
      choose('m-cat', tr`Category`, tr`All categories`, categories(), 'cat'),
      choose('m-level', tr`Level`, tr`All levels`, levels(), 'level'),
      choose('m-format', tr`Format`, tr`All formats`, formats(), 'format'),
      el('label', {}, el('span', { className: 'sr', textContent: tr`Search motions` }), search),
    ),
    el(
      'div',
      { className: 'row m-bar' },
      el('button', { className: 'main', id: 'm-pick', textContent: tr`Random motion`, onclick: pickRandom }),
      el('p', { className: 'soft', id: 'm-count' }),
    ),
    el('section', { className: 'm-shown', id: 'm-shown', ariaLabel: tr`Motion to prepare`, hidden: true }),
    el('ul', { className: 'motions', id: 'm-list' }),
    el('button', {
      className: 'mini',
      id: 'm-more',
      textContent: tr`Show more`,
      onclick: () => {
        at.limit += PAGE;
        drawList();
      },
    }),
  );
}
function drawList() {
  const all = state.cur.motions,
    list = filtered(),
    manage = state.cur.manage;
  const count = all.length ? tr`Showing ${list.length} of ${all.length}` : '';
  if ($('m-count').textContent !== count) $('m-count').textContent = count;
  $('m-pick').disabled = !list.length;
  $('m-more').hidden = list.length <= at.limit;
  const sig = JSON.stringify([list.slice(0, at.limit), state.cur.speakers, manage, Lang.now()]),
    ul = $('m-list');
  if (ul.sig === sig) return;
  ul.sig = sig;
  const focus = ul.contains(document.activeElement) ? document.activeElement.id : '';
  ul.replaceChildren(
    ...(list.length
      ? list.slice(0, at.limit).map(row)
      : [
          el('li', {
            className: 'none',
            textContent: all.length
              ? tr`No motions match.`
              : manage
                ? tr`No motions yet. Add them one by one, or import a list.`
                : tr`No motions yet. Your coach adds them.`,
          }),
        ]),
  );
  if (focus) $(focus)?.focus({ preventScroll: true });
}
export function drawMotions() {
  if (!state.cur.motions) return; // still loading
  if (at.team !== state.cur.id) {
    // Another team: its own choices, and no countdown left running
    Object.assign(at, { team: state.cur.id, cat: '', level: '', format: '', q: '', limit: PAGE, shown: null });
    at.slides.clear();
    at.rows.clear();
    reset();
  }
  const key = JSON.stringify([state.cur.id, state.cur.manage, Lang.now()]);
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
