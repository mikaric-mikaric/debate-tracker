'use strict';
// Puts the tournaments of the three sources together: recorded speeches, Debate Directory, and planned ones
const { addDays, daysBetween } = require('../util/days');

// Debate Directory keeps only the first day of a tournament, and speeches are often dated a day or two later
const SAME_WITHIN = 3;

// A recorded tournament and a Debate Directory one are the same when the speeches are dated
// on its first day or up to SAME_WITHIN days later. A planned tournament disappears once a tournament falls within its days.
// recorded: [{ name, date, speakers, speeches }]; directory: [{ name, date, speakers }]; plans: [{ id, user_id, name, start, end }]
function merge(recorded, directory, plans) {
  const tours = directory.map(d => ({
    kind: 'directory',
    name: d.name,
    date: d.date,
    end: '',
    speakers: [...d.speakers],
    speeches: 0,
    also: [],
  }));
  for (const r of recorded) {
    let best = null;
    for (const t of tours) {
      const gap = daysBetween(t.date, r.date);
      if (gap >= 0 && gap <= SAME_WITHIN && (!best || gap < daysBetween(best.date, r.date))) best = t;
    }
    if (best) {
      best.kind = 'both';
      best.speeches += r.speeches;
      for (const s of r.speakers) if (!best.speakers.includes(s)) best.speakers.push(s);
      if (r.name.toLowerCase() !== best.name.toLowerCase() && !best.also.includes(r.name)) best.also.push(r.name);
    } else
      tours.push({
        kind: 'recorded',
        name: r.name,
        date: r.date,
        end: '',
        speakers: [...r.speakers],
        speeches: r.speeches,
        also: [],
      });
  }
  const held = [...tours];
  for (const p of plans) {
    const last = p.end && p.end > addDays(p.start, SAME_WITHIN) ? p.end : addDays(p.start, SAME_WITHIN);
    if (held.some(t => t.date >= p.start && t.date <= last)) continue;
    tours.push({
      kind: 'planned',
      name: p.name,
      date: p.start,
      end: p.end,
      speakers: [p.user_id],
      speeches: 0,
      also: [],
      plan: p.id,
    });
  }
  return tours.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

module.exports = { merge };
