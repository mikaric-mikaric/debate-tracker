// The Motions tab: motions from one origin at a time. Everyone filters and searches them, and picks one at random, or a
// tough one, to prepare against a countdown. Each pupil marks the motions they practised.
import { $, api, el, nice, noRows, redraw, select, state, toast, tr, update } from '../core.js';
import { ticks, whoTicks } from '../training/ticks.js';
import { ORIGINS } from './origins.js';
import { drawPrepare, prepare, shownMotion, stopPreparing } from './prepare.js';
import { drawTough, forgetWeak, loadWeak, weakTypes } from './tough.js';
import { PAGE, resetView, view } from './view.js';

export const motions = {
  name: 'motions',
  title: () => tr`Motions`,
  part: 'motions',
  load: async team => ({ motions: (await api('GET', `/teams/${team}/motions`)).motions }),
  draw,
};
const origin = () => ORIGINS[view.origin];
const whose = () => [state.me.id, state.cur.id].join();
let opened = ''; // the reader and team that the choices on this tab are for

function draw() {
  if (!state.cur.motions) return; // still loading
  if (opened !== whose()) openTeam();
  update(
    $('motions'),
    [opened, state.cur.manage, view.origin, origin().filters()], // the motion types come later, with the motions
    frame,
  );
  drawTough();
  drawList();
  drawPrepare();
}
// Another team: its own choices, and no countdown left running
function openTeam() {
  opened = whose();
  resetView();
  stopPreparing();
  forgetWeak();
  for (const o of Object.values(ORIGINS)) o.forget?.();
  loadWeak();
  origin().load();
}

/* ---------- around the list ---------- */
const frame = () => [
  el('div', { className: 'row' }, el('h2', { textContent: tr`Motions` }), origin().tools?.() || null),
  el('p', { className: 'soft', textContent: origin().intro() }),
  el(
    'form',
    { className: 'm-filters', role: 'search', ariaLabel: tr`Filter motions`, onsubmit: e => e.preventDefault() },
    el('label', { className: 'm-origin' }, el('span', { textContent: tr`Origin` }), originBox()),
    ...origin().filters().map(filterBox),
    named(tr`Search motions`, searchBox()),
  ),
  el(
    'div',
    { className: 'row m-bar' },
    el(
      'div',
      { className: 'm-picks' },
      el('button', { className: 'main', id: 'm-pick', textContent: tr`Random motion`, onclick: () => pick() }),
      el('button', { className: 'mini', id: 'm-tough', textContent: tr`Tough motion`, onclick: pickTough }),
    ),
    el('p', { className: 'soft', id: 'm-count' }),
  ),
  el('section', { className: 'm-shown', id: 'm-shown', ariaLabel: tr`Motion to prepare`, hidden: true }),
  el('ul', { className: 'motions', id: 'm-list' }),
  el('button', { className: 'mini', id: 'm-more', textContent: tr`Show more`, onclick: showMore }),
];
// The name of a box is only read out, before what is chosen in it: "Category, All categories"
const named = (name, box) => el('label', {}, el('span', { className: 'sr', textContent: name }), box);

function originBox() {
  const names = Object.entries(ORIGINS).map(([value, o]) => [value, o.title()]),
    box = select({ id: 'm-origin' }, names, view.origin);
  // There is no way to get the motions of debatedata.io yet
  box.append(el('option', { value: 'debatedata', textContent: tr`debatedata.io (not available yet)`, disabled: true }));
  box.onchange = () => {
    Object.assign(view, { origin: box.value, type: '', limit: PAGE });
    redraw();
    origin().load();
  };
  return box;
}
function filterBox({ id, key, name, all, choices }) {
  const box = select({ id }, [['', all], ...choices], view[key]);
  box.onchange = () => {
    view[key] = box.value;
    newChoice();
  };
  return named(name, box);
}
function searchBox() {
  const box = el('input', {
    type: 'search',
    id: 'm-q',
    autocomplete: 'off',
    value: view.search,
    placeholder: tr`Search motions`,
  });
  box.oninput = () => {
    view.search = box.value;
    newChoice(300);
  };
  return box;
}
let typing;
// wait: when the server has to be asked, a short pause in typing comes first
function newChoice(wait = 0) {
  view.limit = PAGE;
  clearTimeout(typing);
  if (origin().asks) typing = setTimeout(() => origin().load(), wait);
  else drawList();
}
function showMore() {
  if (origin().asks) return origin().load(true);
  view.limit += PAGE;
  drawList();
}
async function pick(weak) {
  try {
    const motion = await origin().pick(weak, shownMotion());
    if (motion) prepare(origin(), motion);
    else toast(weak ? tr`No motions of your weak types match.` : tr`No motions match.`);
  } catch (e) {
    toast(e.message);
  }
}
const pickTough = () => weakTypes() && pick(weakTypes());

/* ---------- the list ---------- */
function drawList() {
  const { motions: shown, total, of, more } = origin().list(),
    ready = origin().isReady ? origin().isReady() : of > 0,
    count = !ready ? '' : of == null ? tr`${total} motions` : tr`Showing ${total} of ${of}`;
  if ($('m-count').textContent !== count) $('m-count').textContent = count;
  $('m-pick').disabled = !total;
  $('m-more').hidden = !more;
  const empty = ready ? tr`No motions match.` : origin().empty();
  update($('m-list'), [view.origin, shown, empty, state.cur.speakers], () =>
    shown.length ? shown.map(row) : [noRows(empty)],
  );
}
function row(m) {
  const from = origin(),
    whose = whoTicks(),
    done = whose.length && whose.every(s => m.practised[s.id]); // for a speaker, once they practised it themselves
  return el(
    'li',
    { className: done ? 'done' : '' },
    el('b', { textContent: m.text }),
    el(
      'p',
      { className: 'soft m-about' },
      el('span', { textContent: from.about(m) }),
      el('button', {
        className: 'mini',
        id: 'mo-' + m.id,
        textContent: tr`Prepare`,
        ariaLabel: tr`Prepare ${m.text}`,
        onclick: () => prepare(from, m),
      }),
      ...(from.buttons?.(m) || []),
    ),
    m.info ? infoSlide(m) : null,
    ...ticks({
      id: 'mp' + m.id,
      done: m.practised,
      put: (s, date) => from.mark(m, s.id, date),
      said: (s, mine) => (mine ? tr`Marked as practised.` : tr`Marked as practised for ${s.name}.`),
      on: date => tr`Practised ${nice(date)}`,
      off: tr`Not practised`,
      count: (got, all) => tr`Practised by ${got} of ${all}`,
      opened: view.ticks,
    }),
  );
}
function infoSlide(m) {
  const slide = el(
    'details',
    { className: 'm-slide', open: view.slides.has(m.id) },
    el('summary', { id: 'mi-' + m.id, textContent: tr`Info slide` }),
    el('p', { className: 'note', textContent: m.info }),
  );
  slide.ontoggle = () => (slide.open ? view.slides.add(m.id) : view.slides.delete(m.id));
  return slide;
}
