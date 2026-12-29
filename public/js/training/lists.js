// The two lists of the Training tab, debates to watch and learning materials, and what their texts say. Also what the
// reader chose on the tab: the filter of each list, and which rows are unfolded.
import { firstName, isGroup, listed, ms, nice, pair, phrase, state, today, tr } from '../core.js';

export const LISTS = {
  debates: {
    kind: 'debate',
    title: phrase('Debates to watch'),
    filter: phrase('Filter debates'),
    add: phrase('Add debate'),
    edit: phrase('Edit debate'),
    remove: phrase('Delete debate?'),
    count: phrase('{0} of {1} watched'),
    done: phrase('Watched {0}'),
    late: phrase('Watched {0}, late'),
    not: phrase('Not watched'),
    by: phrase('Watched by {0}.'),
    self: phrase('Watched by you.'),
    none: phrase('No debates yet. Your coach adds them.'),
    first: phrase('No debates yet. Everyone here will see what you add.'),
  },
  materials: {
    kind: 'material',
    title: phrase('Learning materials'),
    filter: phrase('Filter materials'),
    add: phrase('Add material'),
    edit: phrase('Edit material'),
    remove: phrase('Delete material?'),
    count: phrase('{0} of {1} completed'),
    done: phrase('Completed {0}'),
    late: phrase('Completed {0}, late'),
    not: phrase('Not completed'),
    by: phrase('Completed by {0}.'),
    self: phrase('Completed by you.'),
    none: phrase('No materials yet. Your coach adds them.'),
    first: phrase('No materials yet. Everyone here will see what you add.'),
  },
};
export const titleOf = (list, item) => (list === 'debates' ? item.motion : item.comment || item.link);

/* ---------- what the reader chose ---------- */
// A filter is 'all', 'done' (by everyone), 'open' (not by everyone; only in a group) or a speaker's id (what they have left)
export const view = {
  filter: { debates: 'all', materials: 'all' },
  bars: new Set(), // in a group: the lists whose bars for each student are unfolded
  ticks: new Set(), // the items whose boxes for each speaker are unfolded
};
export function resetView() {
  view.filter = { debates: 'all', materials: 'all' };
  view.bars.clear();
  view.ticks.clear();
}

export const size = () => state.cur.speakers.length;
// Who an item is for: everyone, or for speech homework the chosen pupils
export const askedOf = item => state.cur.speakers.filter(s => !item.pupils || item.pupils.includes(s.id));
export const allDone = item => askedOf(item).every(s => item.done[s.id]);
export function passes(item, filter) {
  if (filter === 'all') return true;
  if (filter === 'done') return allDone(item);
  if (filter === 'open') return !allDone(item);
  return !item.done[filter];
}
export function filterNames() {
  if (isGroup() && state.cur.manage)
    return [
      ['all', tr`All`],
      ['open', tr`Not done by everyone`],
      ['done', tr`Done by everyone`],
    ];
  const leftFor = s =>
    s.id === state.me.id ? tr`Left for you` : pair() ? tr`Left for partner` : tr`Left for ${firstName(s)}`;
  return [
    ['all', tr`All`],
    ...state.cur.speakers.map(s => [s.id, leftFor(s)]),
    ['done', size() === 1 ? tr`Done` : size() === 2 ? tr`Both done` : tr`Done by everyone`],
  ];
}

/* ---------- due dates ---------- */
// Who still has to do it: a speaker sees only themselves; coaches and admins see every speaker
export const waiting = item =>
  askedOf(item).filter(s => !item.done[s.id] && (state.cur.manage || s.id === state.me.id));
export const isLate = item => !!item.due && item.due < today() && waiting(item).length > 0;
export function dueText(item) {
  if (!waiting(item).length) return tr`Due date was ${nice(item.due)}`;
  const days = Math.round((ms(item.due) - ms(today())) / 864e5);
  if (days < 0) return tr`Late, was due ${nice(item.due)}`;
  if (days === 0) return tr`Due today`;
  return days === 1 ? tr`Due tomorrow` : tr`Due ${nice(item.due)}`;
}
export const whoWaits = item => {
  const names = waiting(item).map(s => s.name);
  return names.length > 3 ? tr`${names.length} of ${askedOf(item).length} still to do` : listed(names);
};
// Open items with a due date come first, soonest at the top; the rest stay newest first
export function byDue(items) {
  const order = item => (item.due && waiting(item).length ? item.due : '9');
  return [...items].sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
}
