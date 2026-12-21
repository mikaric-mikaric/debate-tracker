'use strict';
// The Calendar tab: tournaments (recorded, on Debate Directory, or planned), practice speeches, due dates, completions and level changes.
// The page asks only for the days it shows, so years of data never load at once.
const { get, all, run, tx } = require('../db');
const { Fail, bad, denied, missing, anyDate, idOf, FIELD } = require('./common');
const { mayPlan, isSpeaker, teamFor, manages } = require('./access');
const { people } = require('./teams');
const records = require('./records');

const DAY = 864e5,
  MAX_DAYS = 400,
  MAX_PLAN_DAYS = 31,
  MAX_PLANS = 1000;
// Debate Directory keeps only the first day of a tournament, and speeches are often dated a day or two later
const SAME_WITHIN = 3;
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
// The day of a moment, in the person's own time zone (minutes behind UTC, as the browser gives it)
const dayOf = (ms, tz) => new Date(ms - tz * 60000).toISOString().slice(0, 10);

// Puts the three sources together. A recorded tournament and a Debate Directory one are the same when the speeches are dated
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

function calendar(user, t, q) {
  const from = anyDate(q.get('from') || ''),
    to = anyDate(q.get('to') || ''),
    tz = Number(q.get('tz') || 0);
  if (to < from || daysBetween(from, to) > MAX_DAYS) throw bad('Choose a shorter time.');
  if (!Number.isInteger(tz) || Math.abs(tz) > 840) throw bad('The date is not valid.');
  // Everyone in a team; in a group, a student sees only themselves
  const speakers = people(t, false, user).speakers,
    ids = speakers.map(s => s.id),
    idList = JSON.stringify(ids),
    inside = d => d >= from && d <= to;
  // A week more on each side, so a tournament at the edge is still matched with its other half
  const lo = addDays(from, -7),
    hi = addDays(to, 7),
    loMs = Date.parse(lo + 'T00:00:00Z') - DAY,
    hiMs = Date.parse(hi + 'T00:00:00Z') + 2 * DAY;
  const talks = all(
    `SELECT id, user_id, uploaded, tournament, tournament_date, round, position FROM speeches WHERE user_id IN (SELECT value FROM json_each(?)) AND status <> 'uploading'
    AND (tournament_date BETWEEN ? AND ? OR (tournament_date = '' AND uploaded BETWEEN ? AND ?)) ORDER BY uploaded`,
    idList,
    lo,
    hi,
    loMs,
    hiMs,
  );
  const groups = new Map(),
    practice = [];
  for (const s of talks) {
    const date = s.tournament_date || dayOf(s.uploaded, tz);
    if (!s.tournament) {
      if (inside(date)) practice.push({ id: s.id, user: s.user_id, date, round: s.round, position: s.position });
      continue;
    }
    const k = JSON.stringify([s.tournament, s.tournament_date]);
    if (!groups.has(k)) groups.set(k, { name: s.tournament, date, speakers: [], speeches: 0 });
    const g = groups.get(k);
    g.speeches++;
    if (!g.speakers.includes(s.user_id)) g.speakers.push(s.user_id);
  }
  const directory = new Map();
  if (records.directoryOn)
    for (const id of ids)
      for (const d of records.recordOf(id).tours || []) {
        if (d.date < lo || d.date > hi) continue;
        const k = JSON.stringify([d.name, d.date]);
        if (!directory.has(k)) directory.set(k, { name: d.name, date: d.date, speakers: [] });
        directory.get(k).speakers.push(id);
      }
  const plans = all(
    "SELECT id, user_id, name, start, end FROM plans WHERE user_id IN (SELECT value FROM json_each(?)) AND start <= ? AND (CASE end WHEN '' THEN start ELSE end END) >= ?",
    idList,
    hi,
    lo,
  );
  const may = new Map(ids.map(id => [id, mayPlan(user, id)]));
  const tours = merge([...groups.values()], [...directory.values()], plans)
    .filter(x => (x.end ? x.date <= to && x.end >= from : inside(x.date)))
    .map(x => (x.plan ? { ...x, can: may.get(x.speakers[0]) } : x));
  const items = all(
    "SELECT id, kind, motion, comment, link, due FROM items WHERE team_id = ? AND due BETWEEN ? AND ? AND due <> ''",
    t.id,
    from,
    to,
  ).map(i => ({ id: i.id, kind: i.kind, title: i.kind === 'debate' ? i.motion : i.comment || i.link, due: i.due }));
  const done = all(
    'SELECT c.item_id id, c.user_id user, c.date, i.kind, i.motion, i.comment, i.link FROM completions c JOIN items i ON i.id = c.item_id WHERE i.team_id = ? AND c.date BETWEEN ? AND ? AND c.user_id IN (SELECT value FROM json_each(?))',
    t.id,
    from,
    to,
    idList,
  ).map(c => ({
    id: c.id,
    user: c.user,
    date: c.date,
    kind: c.kind,
    title: c.kind === 'debate' ? c.motion : c.comment || c.link,
  }));
  const levels = all(
    `SELECT l.id, l.user_id user, l.before, l.after, l.at, s.name skill FROM level_changes l JOIN skills s ON s.id = l.skill_id
    WHERE s.team_id = ? AND l.at BETWEEN ? AND ? AND l.user_id IN (SELECT value FROM json_each(?)) ORDER BY l.at`,
    t.id,
    loMs,
    hiMs,
    idList,
  )
    .map(l => ({ id: l.id, user: l.user, skill: l.skill, before: l.before, after: l.after, date: dayOf(l.at, tz) }))
    .filter(l => inside(l.date));
  return { from, to, speakers, directory: records.directoryOn, tours, practice, items, done, levels };
}

function planValues(b) {
  const name = FIELD.tournament(b.name),
    start = anyDate(b.start),
    end = b.end ? anyDate(b.end) : '';
  if (end && end < start) throw bad('The last day cannot be before the first day.');
  if (end && daysBetween(start, end) > MAX_PLAN_DAYS) throw bad('A tournament can last 31 days at most.');
  return { name, start, end: end === start ? '' : end };
}
function addPlan(who, v) {
  if (get('SELECT count(*) n FROM plans WHERE user_id = ?', who).n >= MAX_PLANS)
    throw new Fail(400, 'There are too many planned tournaments. Delete some old ones first.');
  run('INSERT INTO plans (user_id, name, start, end) VALUES (?, ?, ?, ?)', who, v.name, v.start, v.end);
}
function planRow(user, id) {
  const p = get('SELECT * FROM plans WHERE id = ?', idOf(id));
  if (!p) throw missing();
  if (!mayPlan(user, p.user_id))
    throw p.user_id === user.id ||
      get(
        'SELECT 1 x FROM team_speakers a JOIN team_speakers b ON b.team_id = a.team_id WHERE a.user_id = ? AND b.user_id = ?',
        user.id,
        p.user_id,
      )
      ? denied()
      : missing();
  return p;
}

const routes = [
  {
    method: 'GET',
    path: /^\/api\/teams\/(\d+)\/calendar$/,
    access: 'user',
    handle: ({ req, user, params }) =>
      calendar(user, teamFor(user, params[1]), new URL(req.url, 'http://x').searchParams),
  },
  // A speaker plans for themselves, a coach or admin for any speaker. Ticking "partner" adds the same tournament for the
  // team's other speakers too (not in a group, where students plan for themselves).
  {
    method: 'POST',
    path: /^\/api\/teams\/(\d+)\/plans$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const t = teamFor(user, params[1]),
        who = data.user ? idOf(data.user) : user.id;
      if (!isSpeaker(t.id, who)) throw missing();
      if (who !== user.id && !manages(user, t)) throw denied();
      const v = planValues(data),
        others =
          data.partner && t.kind !== 'group'
            ? all('SELECT user_id FROM team_speakers WHERE team_id = ? AND user_id <> ?', t.id, who).map(r => r.user_id)
            : [];
      tx(() => {
        addPlan(who, v);
        for (const o of others) addPlan(o, v);
      });
      return {};
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/plans\/(\d+)$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const p = planRow(user, params[1]),
        v = planValues(data);
      run('UPDATE plans SET name = ?, start = ?, end = ? WHERE id = ?', v.name, v.start, v.end, p.id);
      return {};
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/plans\/(\d+)$/,
    access: 'user',
    handle: ({ user, params }) => {
      run('DELETE FROM plans WHERE id = ?', planRow(user, params[1]).id);
      return {};
    },
  },
];

module.exports = { routes, merge, addDays, daysBetween, dayOf };
