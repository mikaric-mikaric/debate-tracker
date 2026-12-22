// The Calendar tab: two months side by side, and a third column with the way to other months, the legend and the chosen day
import { $, api, el, speakerOf, state, today, tr, update } from '../core.js';
import { firstKind, lastDay, marks, monthCells, monthOf, shift } from './grid.js';
import { sidePart } from './side.js';
import { choose, dayName, EVENTS, firstMonth, legendFolded, mark, monthName, view, weekday } from './view.js';

export const calendar = {
  name: 'calendar',
  title: () => tr`Calendar`,
  part: 'calendar',
  load,
  draw,
};

async function load(team) {
  const from = firstMonth() + '-01',
    to = lastDay(shift(firstMonth(), 1)),
    tz = new Date().getTimezoneOffset(); // so that a moment falls on the reader's own day
  return { calendar: await api('GET', `/teams/${team}/calendar?from=${from}&to=${to}&tz=${tz}`) };
}

function draw() {
  const events = state.cur.calendar;
  if (!events) return; // still loading
  if (view.whose !== 'both' && !speakerOf(view.whose)) view.whose = 'both';
  const shows = [events, view, [...view.hidden], legendFolded(), today(), state.cur.speakers];
  update($('calendar'), shows, () => {
    const month = monthOf(events.from), // what was loaded; the chosen month may still be on its way
      days = marks(events, view.whose, view.hidden);
    return [
      el('h2', { className: 'sr', textContent: tr`Calendar` }),
      el(
        'div',
        { className: 'cal' },
        monthPart(month, days),
        monthPart(shift(month, 1), days),
        sidePart(month, days, events.directory),
      ),
    ];
  });
}

const monthPart = (month, days) =>
  el(
    'section',
    { className: 'month' },
    el('h3', { textContent: monthName(month) }),
    el(
      'div',
      { className: 'grid' },
      ...Array.from({ length: 7 }, (_, i) => el('span', { ariaHidden: 'true', textContent: weekday(i) })),
      ...monthCells(month).map(day => (day ? dayBox(day, days.get(day) || []) : el('span', { className: 'blank' }))),
    ),
  );
// One icon fits in a day's box; "+2" stands for the other kinds. The day's list shows every event.
function dayBox(day, events) {
  const kinds = [...new Set(events.map(e => e.kind))],
    first = firstKind(events),
    on = day === view.day,
    classes = [day === today() && 'now', on && 'on', events.length && 'has'];
  return el(
    'button',
    {
      id: 'day-' + day,
      className: classes.filter(Boolean).join(' '),
      ariaPressed: String(on),
      ariaLabel: kinds.length ? `${dayName(day)}: ${kinds.map(k => tr(EVENTS[k])).join(', ')}` : dayName(day),
      onclick: () => choose({ day: on ? null : day }),
    },
    el('b', { textContent: String(Number(day.slice(8))) }),
    el(
      'span',
      { className: 'marks' },
      first ? mark(first) : null,
      kinds.length > 1 ? el('small', { textContent: '+' + (kinds.length - 1) }) : null,
    ),
  );
}
