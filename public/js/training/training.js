// The Training tab: what is due next, speech homework, the debates to watch, the learning materials, and the skills with each speaker's
// level. A group has no skills.
import { $, api, el, label, redraw, state, toast, today, tr, update, updateRows } from '../core.js';
import { drawHomework, homework, homeworkPart } from './homework.js';
import { editItem, itemRow } from './items.js';
import {
  allDone,
  byDue,
  dueText,
  filterNames,
  isLate,
  LISTS,
  passes,
  resetView,
  size,
  titleOf,
  view,
  waiting,
  whoWaits,
} from './lists.js';
import { drawSkills, skillsPanel } from './skills.js';
import { keepTexts, textNow } from './texts.js';
import { folded } from './ticks.js';

export const training = {
  name: 'training',
  title: () => tr`Training`,
  part: 'training',
  ownMain: true, // it makes its own <main>, with the skills in a panel under it
  start: build,
  draw,
};

function build() {
  resetView();
  parts = {
    due: el('section', { id: 'due', hidden: true }),
    homework: homeworkPart(),
    ...Object.fromEntries(Object.keys(LISTS).map(name => [name, listPart(name)])),
    skills: skillsPanel(),
  };
  $('training').replaceChildren(el('main', { className: 'in', id: 'lists' }));
  arrange();
}
let parts = {},
  arranged = '';
// Puts the sections in the team's order. Only when it changed: moving a part would take the focus from it.
function arrange() {
  const order = state.cur.sections,
    box = $('lists');
  if (box.childElementCount && arranged === order.join()) return;
  arranged = order.join();
  box.append(...order.map(name => parts[name]));
  // The two lists stand side by side. One that is not beside the other takes the whole width.
  const apart = Math.abs(order.indexOf('debates') - order.indexOf('materials')) !== 1;
  for (const name in LISTS) parts[name].classList.toggle('wide', apart);
}
// name: 'debates' or 'materials'
const listPart = name =>
  el(
    'section',
    {},
    el(
      'div',
      { className: 'row' },
      el('h2', { textContent: tr(LISTS[name].title) }),
      mayFold() ? el('button', { className: 'mini', id: 'fold-' + name, onclick: () => unfold(name) }) : null,
      state.cur.manage
        ? el('button', {
            className: 'main',
            id: 'add-' + name,
            textContent: tr(LISTS[name].add),
            onclick: () => editItem(name),
          })
        : null,
    ),
    el('div', { className: 'prog', id: 'prog-' + name }),
    el(
      'div',
      { className: 'tabs', id: 'tabs-' + name, role: 'group', ariaLabel: tr(LISTS[name].filter) },
      ...filterNames().map(([filter, textContent]) => {
        const choose = () => {
          view.filter[name] = filter;
          redraw();
        };
        const button = el('button', { textContent, onclick: choose });
        button.dataset.filter = filter;
        return button;
      }),
    ),
    el('ul', { id: 'list-' + name }),
  );

// A speaker of the team can fold a list to what they have left, and it starts that way. A coach always sees all of it.
const mayFold = () => !state.cur.manage && state.cur.speakers.some(s => s.id === state.me.id);
const isFolded = name => mayFold() && !state.me.openLists.includes(name);
async function unfold(name) {
  const open = isFolded(name);
  try {
    await api('PUT', '/me/lists', { list: name, open });
    state.me.openLists = [...state.me.openLists.filter(n => n !== name), ...(open ? [name] : [])];
    redraw();
  } catch (e) {
    toast(e.message);
  }
}

function draw() {
  arrange();
  drawSkills();
  drawDue();
  drawHomework();
  keepTexts();
  for (const name in LISTS) drawList(name);
}
function drawList(name) {
  const items = byDue(state.cur[name]),
    short = isFolded(name),
    filter = short ? state.me.id : view.filter[name]; // folded: only what the reader has left
  // Nothing to count or filter in an empty list
  $('prog-' + name).hidden = $('tabs-' + name).hidden = short || !items.length;
  const button = $('fold-' + name);
  if (button) {
    button.hidden = !items.length;
    button.textContent = short ? tr`Show all` : tr`Show only what is left`;
    button.ariaExpanded = String(!short);
  }
  for (const button of $('tabs-' + name).children)
    button.setAttribute('aria-pressed', button.dataset.filter === String(filter));
  drawProgress(name, items);
  $('list-' + name).classList.toggle('short', short); // tighter rows, see training.css
  updateRows(
    $('list-' + name),
    // A row looks different on another day, in another filter and with its file open, so they are part of what it is
    // drawn from
    items.filter(item => passes(item, filter)).map(item => ({ ...item, today: today(), filter, text: textNow(item) })),
    item => itemRow(name, item),
    emptyText(name, items, filter),
  );
}
function emptyText(name, items, filter) {
  if (!items.length) return tr(state.cur.manage ? LISTS[name].first : LISTS[name].none);
  if (filter !== 'done') return tr`Nothing left.`; // also a folded list
  if (size() === 1) return tr`Nothing finished yet.`;
  return size() === 2 ? tr`Nothing finished by both yet.` : tr`Nothing finished by everyone yet.`;
}

// A bar for each speaker. A group's coach sees one bar for the whole group, and each student's when they unfold the list.
// Drawn again only when something changed, so the bars do not move on every refresh.
function drawProgress(name, items) {
  const { speakers } = state.cur;
  const bar = (who, done) => {
    const length = el('i');
    length.style.width = (items.length ? (done / items.length) * 100 : 0) + '%';
    return el(
      'div',
      {},
      el(
        'p',
        {},
        el('span', { textContent: who }),
        el('span', { textContent: tr(LISTS[name].count, done, items.length) }),
      ),
      el('div', { className: 'bar' }, length),
    );
  };
  const each = () => speakers.map(s => bar(label(s), items.filter(item => item.done[s.id]).length));
  update($('prog-' + name), [items.map(item => item.done), speakers, folded()], () => {
    if (!folded()) return each();
    const students = el(
      'details',
      { className: 'by', open: view.bars.has(name) },
      el('summary', { textContent: tr`By student` }),
      ...each(),
    );
    students.ontoggle = () => (students.open ? view.bars.add(name) : view.bars.delete(name));
    return [bar(tr`Done by everyone`, items.filter(allDone).length), students];
  });
}

// The next things with a due date, from both lists
function drawDue() {
  const all = [
      ...homework(),
      ...Object.keys(LISTS).flatMap(name => state.cur[name].map(item => ({ ...item, title: titleOf(name, item) }))),
    ],
    open = byDue(all).filter(item => item.due && waiting(item).length),
    late = open.filter(isLate).length;
  $('due').hidden = !open.length;
  update($('due'), [today(), open, state.cur.speakers], () => [
    el('h2', { textContent: late ? tr`Due next, ${late} late` : tr`Due next` }),
    el(
      'ol',
      {},
      ...open
        .slice(0, 5)
        .map(item =>
          el(
            'li',
            { className: isLate(item) ? 'late' : '' },
            el('strong', { textContent: dueText(item) }),
            el('span', { textContent: item.title }),
            state.cur.manage ? el('small', { textContent: whoWaits(item) }) : null,
          ),
        ),
    ),
    open.length > 5 ? el('p', { textContent: tr`And ${open.length - 5} more below.` }) : null,
  ]);
}
