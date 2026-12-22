// The calendar's arithmetic: months, days and which marks go on which day. It imports nothing and does not touch the page,
// so the tests can run it without a browser.
const pad = n => String(n).padStart(2, '0');
export const monthOf = d => d.slice(0, 7);
// 'YYYY-MM' moved by n months
export function shift(ym, n) {
  const [y, m] = ym.split('-').map(Number),
    i = y * 12 + m - 1 + n;
  return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}`;
}
export const lastDay = ym => {
  const [y, m] = ym.split('-').map(Number);
  return `${ym}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
};
// The cells of a month, weeks starting on Monday: empty cells first, then every day
export function monthCells(ym) {
  const [y, m] = ym.split('-').map(Number),
    first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7,
    n = Number(lastDay(ym).slice(8));
  return [...Array(first).fill(null), ...Array.from({ length: n }, (_, i) => `${ym}-${pad(i + 1)}`)];
}
export function daysFrom(a, b) {
  // every day from a to b
  const out = [];
  for (let t = Date.parse(a + 'T00:00:00Z'), end = Date.parse(b + 'T00:00:00Z'); t <= end; t += 864e5)
    out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
// The kinds of mark, in the order they are drawn and listed
export const KINDS = ['both', 'recorded', 'directory', 'planned', 'practice', 'due', 'done', 'up', 'down'];
// A day's box shows one icon: the first of its kinds in this order. The day's list shows everything.
export const FIRST = ['planned', 'both', 'recorded', 'directory', 'practice', 'due', 'done', 'up', 'down'];
export const firstKind = list => FIRST.find(k => list.some(x => x.kind === k)) || null;
// Every mark on every day, after the filters. who is 'both' or a speaker's id; hide holds kinds that are switched off.
export function marks(data, who = 'both', hide = new Set()) {
  const days = new Map(),
    mine = id => who === 'both' || id === who;
  const add = (day, kind, x) => {
    if (hide.has(kind) || day < data.from || day > data.to) return;
    if (!days.has(day)) days.set(day, []);
    days.get(day).push({ kind, ...x });
  };
  for (const t of data.tours)
    if (who === 'both' || t.speakers.includes(who))
      for (const d of t.end ? daysFrom(t.date, t.end) : [t.date]) add(d, t.kind, { tour: t });
  for (const s of data.practice) if (mine(s.user)) add(s.date, 'practice', { talk: s });
  for (const i of data.items) add(i.due, 'due', { item: i });
  for (const c of data.done) if (mine(c.user)) add(c.date, 'done', { item: c });
  // A level that went up, or was set for the first time, is "up"; one that went down or was cleared is "down"
  for (const l of data.levels)
    if (mine(l.user))
      add(l.date, l.after != null && (l.before == null || l.after > l.before) ? 'up' : 'down', { level: l });
  for (const list of days.values()) list.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  return days;
}
