// The third column of the calendar: the way to other months, whose events are shown, the legend and the chosen day
import { el, field, iconButton, inTeam, pad, select, short, state, today, tr } from '../core.js';
import { dayPart } from './day.js';
import { KINDS, monthOf, shift } from './grid.js';
import { editPlan } from './plan.js';
import {
  choose,
  EVENTS,
  firstMonth,
  foldLegend,
  goTo,
  legendFolded,
  mark,
  monthOnly,
  readerFirst,
  view,
} from './view.js';

// month: the first one shown. withDirectory: whether Debate Directory is on, else its kinds are left out of the legend.
export const sidePart = (month, days, withDirectory) =>
  el(
    'aside',
    { className: 'cal-side' },
    el('button', {
      className: 'mini cal-today',
      id: 'cal-today',
      textContent: tr`Move to today`,
      onclick: () => goTo(monthOf(today()), today()),
    }),
    monthPicker(month),
    state.cur.manage || inTeam()
      ? el('button', {
          className: 'main',
          id: 'add-plan',
          textContent: tr`Add planned tournament`,
          onclick: () => editPlan(),
        })
      : null,
    whosePicker(),
    ...legend(KINDS.filter(kind => withDirectory || !['both', 'directory'].includes(kind))),
    el('div', { className: 'day', id: 'cal-day', ariaLive: 'polite' }, ...dayPart(view.day, days.get(view.day) || [])),
  );

function monthPicker(month) {
  const [year, monthOfYear] = month.split('-'),
    now = Number(today().slice(0, 4)),
    from = Math.min(year, now - 10),
    to = Math.max(year, now + 2);
  const months = Array.from({ length: 12 }, (_, i) => [pad(i + 1), monthOnly(i)]),
    years = Array.from({ length: to - from + 1 }, (_, i) => [from + i, String(from + i)]);
  // Counted from the chosen month, which may still be loading, so two quick presses move two months
  const arrow = (id, way, label, by) => iconButton('arrow ' + way, id, label, () => goTo(shift(firstMonth(), by)));
  return el(
    'div',
    { className: 'cal-nav' },
    arrow('cal-prev', 'prev', tr`Previous month`, -1),
    select(
      { id: 'cal-month', ariaLabel: tr`Month`, onchange: e => goTo(`${year}-${e.target.value}`) },
      months,
      monthOfYear,
    ),
    select(
      { id: 'cal-year', ariaLabel: tr`Year`, onchange: e => goTo(`${e.target.value}-${monthOfYear}`) },
      years,
      year,
    ),
    arrow('cal-next', 'next', tr`Next month`, 1),
  );
}

// Everyone, or one speaker. A team of up to five gets a button each; a group's coach chooses from a list. A speaker on
// their own needs neither.
function whosePicker() {
  const { speakers } = state.cur;
  if (speakers.length < 2) return null;
  const everyone = speakers.length === 2 ? tr`Both speakers` : tr`Everyone`,
    choices = [['both', everyone], ...readerFirst().map(s => [s.id, short(s)])];
  if (speakers.length > 5) {
    const list = select({ id: 'cal-who' }, choices, view.whose);
    list.onchange = () => choose({ whose: list.value === 'both' ? 'both' : Number(list.value) });
    const box = field(tr`Whose events`, list);
    box.className = 'whose';
    return box;
  }
  return el(
    'div',
    { className: 'tabs', role: 'group', ariaLabel: tr`Whose events` },
    ...choices.map(([whose, textContent]) =>
      el('button', {
        id: 'cal-who-' + whose,
        textContent,
        ariaPressed: String(view.whose === whose),
        onclick: () => choose({ whose }),
      }),
    ),
  );
}

// What each icon means, with a box that switches that kind on and off
function legend(kinds) {
  const folded = legendFolded(),
    off = kinds.filter(kind => view.hidden.has(kind)).length;
  const row = kind => {
    const box = el('input', { type: 'checkbox', id: 'cal-show-' + kind, checked: !view.hidden.has(kind) });
    box.onchange = () => {
      if (box.checked) view.hidden.delete(kind);
      else view.hidden.add(kind);
      choose({});
    };
    return el('li', {}, el('label', {}, box, mark(kind), el('span', { textContent: tr(EVENTS[kind]) })));
  };
  return [
    el(
      'div',
      { className: 'legend-h' },
      el('h3', { textContent: tr`Legend` }),
      el('button', {
        className: 'mini',
        id: 'cal-fold',
        textContent: folded ? tr`Show legend` : tr`Hide legend`,
        ariaExpanded: String(!folded),
        onclick: () => foldLegend(!folded),
      }),
    ),
    folded && off
      ? el('p', {
          className: 'soft',
          id: 'cal-off',
          textContent: off === 1 ? tr`1 kind of event is hidden.` : tr('{0} kinds of events are hidden.', off),
        })
      : null,
    folded ? null : el('ul', { className: 'legend', id: 'cal-legend' }, ...kinds.map(row)),
  ];
}
