// What the reader chose on the Motions tab. It stays while they look at other tabs, and starts again in another team.
const START = {
  origin: 'dd', // where the motions come from: 'dd' (Debate Directory), 'bank' (from the coach) or 'speeches'
  search: '',
  category: '', // these three are for the bank
  level: '',
  format: '',
  type: '', // the motion type, for Debate Directory and speeches
  limit: 100, // how many are shown; Show more adds this many again
};
export const PAGE = START.limit;
export const view = {
  ...START,
  slides: new Set(), // the info slides that are unfolded
  ticks: new Set(), // in a group, the motions whose boxes for each student are unfolded
};
export function resetView() {
  Object.assign(view, START);
  view.slides.clear();
  view.ticks.clear();
}

const lower = s => s.toLocaleLowerCase();
// Whether one of these texts has what was typed in the search box
export function matches(...texts) {
  const words = lower(view.search.trim());
  return !words || texts.some(text => lower(text).includes(words));
}
// One at random, but not the one that is shown already
export function anyOf(list, shown) {
  const others = list.length > 1 ? list.filter(m => m.id !== shown?.id) : list;
  return others[Math.floor(Math.random() * others.length)] || null;
}
