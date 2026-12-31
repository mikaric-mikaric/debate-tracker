'use strict';
// The Calendar tab: tournaments (recorded, on Debate Directory, or planned), practice speeches, due dates, completions and
// level changes. The page asks only for the days it shows, so years of data never load at once.
const { all, idList } = require('../db');
const config = require('../config');
const { bad } = require('../errors');
const { anyDate } = require('../checks');
const { recordOf } = require('../directory/records');
const { mayPlan, teamFor } = require('../teams/access');
const { people } = require('../teams/members');
const { assignments, isDone } = require('../teams/homework');
const { DAY, startOf, addDays, daysBetween, dayOf } = require('../util/days');
const { titleOf } = require('../util/titles');
const { merge } = require('./merge');
const Lang = require('../../public/lang.js');

const MAX_DAYS = 400; // in one request

// The days a request asks for. days.near is a week longer on each side, so a tournament at the edge is still matched with
// its other half; days.ms are the same days as moments, a little wider for all time zones.
function daysOf(query) {
  const from = anyDate(query.get('from') || ''),
    to = anyDate(query.get('to') || ''),
    tz = Number(query.get('tz') || 0); // minutes behind UTC, as the browser gives it
  if (to < from || daysBetween(from, to) > MAX_DAYS) throw bad('Choose a shorter time.');
  if (!Number.isInteger(tz) || Math.abs(tz) > 840) throw bad('The date is not valid.');
  const near = { from: addDays(from, -7), to: addDays(to, 7) };
  return {
    from,
    to,
    tz,
    near,
    ms: { from: startOf(near.from) - DAY, to: startOf(near.to) + 2 * DAY },
    has: day => day >= from && day <= to,
  };
}

// The page keeps speech homework under one tournament name (public/js/speeches/names.js). It is not a tournament that was
// held, so it counts as practice: else it would take planned and Debate Directory tournaments on its days for itself.
const HOMEWORK = Lang.LIST.map(l => Lang.text(l, 'Homework speeches').toLowerCase());
const isHomework = name => HOMEWORK.includes(name.trim().toLowerCase());

// Speeches with a tournament, one entry per tournament, and the others, which are practice. ids: whose, as a JSON list.
function recorded(ids, days) {
  const speeches = all(
    `SELECT id, user_id, uploaded, tournament, tournament_date, round, position FROM speeches
    WHERE user_id IN (SELECT value FROM json_each(?)) AND status <> 'uploading'
    AND (tournament_date BETWEEN ? AND ? OR (tournament_date = '' AND uploaded BETWEEN ? AND ?)) ORDER BY uploaded`,
    ids,
    days.near.from,
    days.near.to,
    days.ms.from,
    days.ms.to,
  );
  const tournaments = new Map(),
    practice = [];
  for (const s of speeches) {
    const date = s.tournament_date || dayOf(s.uploaded, days.tz);
    if (!s.tournament || isHomework(s.tournament)) {
      if (days.has(date)) practice.push({ id: s.id, user: s.user_id, date, round: s.round, position: s.position });
      continue;
    }
    const key = JSON.stringify([s.tournament, s.tournament_date]);
    if (!tournaments.has(key)) tournaments.set(key, { name: s.tournament, date, speakers: [], speeches: 0 });
    const t = tournaments.get(key);
    t.speeches++;
    if (!t.speakers.includes(s.user_id)) t.speakers.push(s.user_id);
  }
  return { tournaments: [...tournaments.values()], practice };
}
// The speakers' tournaments on Debate Directory
function onDirectory(speakers, days) {
  const tournaments = new Map();
  if (config.directory.on)
    for (const { id } of speakers)
      for (const d of recordOf(id).tours || []) {
        if (d.date < days.near.from || d.date > days.near.to) continue;
        const key = JSON.stringify([d.name, d.date]);
        if (!tournaments.has(key)) tournaments.set(key, { name: d.name, date: d.date, speakers: [] });
        tournaments.get(key).speakers.push(id);
      }
  return [...tournaments.values()];
}
const planned = (ids, days) =>
  all(
    `SELECT id, user_id, name, start, end FROM plans WHERE user_id IN (SELECT value FROM json_each(?))
    AND start <= ? AND (CASE end WHEN '' THEN start ELSE end END) >= ?`,
    ids,
    days.near.to,
    days.near.from,
  );
const dueItems = (t, days) =>
  all(
    "SELECT id, kind, motion, comment, link, due FROM items WHERE team_id = ? AND due BETWEEN ? AND ? AND due <> ''",
    t.id,
    days.from,
    days.to,
  ).map(i => ({ id: i.id, kind: i.kind, title: titleOf(i), due: i.due }));
const finished = (t, ids, days) =>
  all(
    `SELECT c.item_id id, c.user_id user, c.date, i.kind, i.motion, i.comment, i.link
    FROM completions c JOIN items i ON i.id = c.item_id
    WHERE i.team_id = ? AND c.date BETWEEN ? AND ? AND c.user_id IN (SELECT value FROM json_each(?))`,
    t.id,
    days.from,
    days.to,
    ids,
  ).map(c => ({ id: c.id, user: c.user, date: c.date, kind: c.kind, title: titleOf(c) }));
// Speech homework among the due dates, and when each shown speaker did it
function homework(t, shown, days) {
  const rows = assignments('h.team_id = ?', t.id),
    due = new Map(),
    done = [];
  for (const r of rows) {
    if (!shown.has(r.user)) continue;
    const item = { id: r.id, kind: 'speech', title: r.motion };
    if (r.due && r.due >= days.from && r.due <= days.to) due.set(r.id, { ...item, due: r.due });
    const day = !isDone(r) ? '' : r.hand === 1 ? r.date : dayOf(r.spoken, days.tz);
    if (day && days.has(day)) done.push({ ...item, user: r.user, date: day });
  }
  return { due: [...due.values()], done };
}
const levelChanges = (t, ids, days) =>
  all(
    `SELECT l.id, l.user_id user, l.before, l.after, l.at, s.name skill FROM level_changes l JOIN skills s ON s.id = l.skill_id
    WHERE s.team_id = ? AND l.at BETWEEN ? AND ? AND l.user_id IN (SELECT value FROM json_each(?)) ORDER BY l.at`,
    t.id,
    days.ms.from,
    days.ms.to,
    ids,
  )
    .map(l => ({
      id: l.id,
      user: l.user,
      skill: l.skill,
      before: l.before,
      after: l.after,
      date: dayOf(l.at, days.tz),
    }))
    .filter(l => days.has(l.date));

function calendar(user, t, query) {
  const days = daysOf(query),
    speakers = people(user, t).speakers.map(s => ({ id: s.id, name: s.name })), // in a group, a student sees only themselves
    ids = idList(speakers.map(s => s.id)),
    { tournaments, practice } = recorded(ids, days),
    may = new Map(speakers.map(s => [s.id, mayPlan(user, s.id)])),
    set = homework(t, new Set(speakers.map(s => s.id)), days);
  const tours = merge(tournaments, onDirectory(speakers, days), planned(ids, days))
    .filter(x => (x.end ? x.date <= days.to && x.end >= days.from : days.has(x.date)))
    .map(x => (x.plan ? { ...x, can: may.get(x.speakers[0]) } : x));
  return {
    from: days.from,
    to: days.to,
    speakers,
    directory: config.directory.on,
    tours,
    practice,
    items: [...dueItems(t, days), ...set.due],
    done: [...finished(t, ids, days), ...set.done],
    levels: levelChanges(t, ids, days),
  };
}

const routes = [
  {
    method: 'GET',
    path: '/api/teams/:team/calendar',
    access: 'user',
    handle: ({ user, params, query }) => calendar(user, teamFor(user, params.team), query),
  },
];

module.exports = { routes };
