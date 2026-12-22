// What the reader chose on the Calendar tab, and how days, months and people are written there. It stays while they look at
// other tabs.
import { el, kept, phrase, redraw, refresh, short, speakerOf, state, today } from '../core.js';
import { monthOf } from './grid.js';

export const view = {
  first: null, // the first of the two months, '2026-12'
  day: null, // the chosen day
  whose: 'both', // 'both' (everyone) or a speaker's id
  hidden: new Set(), // kinds of event that are switched off in the legend
};
export const firstMonth = () => (view.first ??= monthOf(today()));
// Other months are loaded from the server
export function goTo(month, day = null) {
  Object.assign(view, { first: month, day });
  return refresh();
}
// Any other choice only draws the tab again
export function choose(values) {
  Object.assign(view, values);
  redraw();
}

// Whether the legend is folded away. Kept in this browser, like the theme and the language.
const LEGEND = 'legend';
export const legendFolded = () => kept.get(LEGEND) === 'hidden';
export function foldLegend(fold) {
  kept.set(LEGEND, fold ? 'hidden' : null);
  redraw();
}

/* ---------- names and icons ---------- */
export const EVENTS = {
  both: phrase('Tournament: recorded speeches and Debate Directory'),
  recorded: phrase('Tournament: recorded speeches only'),
  directory: phrase('Tournament: Debate Directory only'),
  planned: phrase('Planned tournament'),
  practice: phrase('Practice speech'),
  due: phrase('Assignment due'),
  done: phrase('Assignment completed'),
  up: phrase('Skill level went up'),
  down: phrase('Skill level went down'),
};
// Its icon
export const mark = kind => el('i', { className: 'ev ' + kind, ariaHidden: 'true' });

const written = (date, how) => date.toLocaleDateString(Lang.locale(), { ...how, timeZone: 'UTC' });
export const monthName = month => written(new Date(month + '-15T12:00:00Z'), { month: 'long', year: 'numeric' });
export const dayName = day =>
  written(new Date(day + 'T12:00:00Z'), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
// "Mon" for 0, "Sun" for 6 (1 January 2024 was a Monday); "January" for 0
export const weekday = i => written(new Date(Date.UTC(2024, 0, 1 + i)), { weekday: 'short' });
export const monthOnly = i => written(new Date(Date.UTC(2024, i, 15)), { month: 'long' });
// "You, Ana"; people who left the team are left out
export const names = ids => ids.map(speakerOf).filter(Boolean).map(short).join(', ');
// A speaker sees "You" before "Partner"
export const readerFirst = () =>
  [...state.cur.speakers].sort((a, b) => (b.id === state.me.id) - (a.id === state.me.id));
