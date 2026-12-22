// Texts in the chosen language, numbers and dates. The dictionary and the choice of language are in lang.js (Lang).
// tr`Delete ${name}` gives the text in the chosen language; tr('{0} points', n) does the same.
export const tr = (text, ...values) => Lang.t(text, ...values);
// Marks a text that is written in a list and translated later, with tr, where it is used. A test looks for a
// translation of every text in tr and phrase.
export const phrase = text => text;

export const pad = n => String(n).padStart(2, '0');
export const dec = s => (Lang.now() === 'en' ? s : s.replace('.', ',')); // decimal comma in Serbian
export const and = () => ' ' + tr('and') + ' ';
// "Ana and Ben", or "Ana, Ben, Vera" for more than two
export const listed = names => names.join(names.length > 2 ? ', ' : and());

/* ---------- dates: a day is '2026-12-21', a moment is a number of milliseconds ---------- */
const DAY = { day: 'numeric', month: 'short', year: 'numeric' };
// "21 Dec 2026", from a day
export const nice = day => {
  const [y, m, d] = day.split('-');
  return new Date(y, m - 1, d).toLocaleDateString(Lang.locale(), DAY);
};
// "21 Dec 2026", from a moment
export const dayOf = moment => new Date(moment).toLocaleDateString(Lang.locale(), DAY);
// "21 Dec 2026, 18:30"
export const dateTime = moment =>
  new Date(moment).toLocaleString(Lang.locale(), { ...DAY, hour: '2-digit', minute: '2-digit' });
export const today = () => {
  const d = new Date();
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
};
// The moment a day starts, for counting days between two dates
export const ms = day => Date.parse(day + 'T00:00:00Z');
