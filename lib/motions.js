'use strict';
// The motion bank: motions a coach collects for a team or group, with an optional info slide, a category, a level and a format.
// Everyone in the team sees the bank; the coach and admins add, import, change and delete motions. Each pupil marks the motions
// they practised, and the coach and admins can mark them for any pupil. In a group, a student sees only their own marks.
const { get, all, run, tx } = require('../db');
const { bad, denied, missing, date, idOf, FIELD } = require('./common');
const { isSpeaker, teamFor, manages, seesAll, row, managedRow, targetTeams } = require('./access');
const { MOTION } = require('../public/rules.js');

// A code from one of the lists in MOTION. Empty gives the usual choice, so a request without it still works.
const pick = (v, list, usual, message) => {
  if (v == null || v === '') return usual;
  if (!list.includes(v)) throw bad(message);
  return v;
};
// What a motion has besides its text. An import gives the same to every motion in it.
const details = b => ({
  info: FIELD.info.optional(b.info),
  category: pick(b.category, MOTION.categories, 'other', 'Choose a category.'),
  level: pick(b.level, MOTION.levels, 'open', 'Choose a level.'),
  format: pick(b.format, MOTION.formats, 'any', 'Choose a format.'),
  source: FIELD.source.optional(b.source),
});
// Two motions are the same when only capital letters or spaces differ
const same = t => t.toLowerCase().replace(/\s+/g, ' ');
const full = () => bad(`A team or group can have at most ${MOTION.max} motions. Delete some first.`);
const count = t => get('SELECT count(*) n FROM motions WHERE team_id = ?', t.id).n;

function add(t, text, d) {
  run(
    'INSERT INTO motions (team_id, text, info, category, level, format, source, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    t.id,
    text,
    d.info,
    d.category,
    d.level,
    d.format,
    d.source,
    Date.now(),
  );
}

// The bank, newest first, with each motion's practised marks of the team's current pupils that the reader may see
function list(user, t) {
  const every = seesAll(user, t),
    marks = {};
  for (const r of all(
    `SELECT p.motion_id, p.user_id, p.date FROM motion_practice p JOIN motions m ON m.id = p.motion_id
    JOIN team_speakers s ON s.team_id = m.team_id AND s.user_id = p.user_id WHERE m.team_id = ?`,
    t.id,
  ))
    if (every || r.user_id === user.id) (marks[r.motion_id] ??= {})[r.user_id] = r.date;
  return all(
    'SELECT id, text, info, category, level, format, source, created FROM motions WHERE team_id = ? ORDER BY id DESC',
    t.id,
  ).map(m => ({ ...m, practised: marks[m.id] || {} }));
}

const routes = [
  {
    method: 'GET',
    path: /^\/api\/teams\/(\d+)\/motions$/,
    access: 'user',
    handle: ({ user, params }) => ({ motions: list(user, teamFor(user, params[1])) }),
  },
  // One motion, to one or more teams and groups
  {
    method: 'POST',
    path: /^\/api\/motions$/,
    access: 'user',
    handle: ({ user, data }) => {
      const teams = targetTeams(user, data.teams),
        text = FIELD.motion(data.text),
        d = details(data);
      if (teams.some(t => count(t) >= MOTION.max)) throw full();
      tx(() => teams.forEach(t => add(t, text, d)));
      return {};
    },
  },
  // Many motions, one per line, with the same details. Empty lines and motions the team already has are skipped.
  {
    method: 'POST',
    path: /^\/api\/motions\/import$/,
    access: 'user',
    handle: ({ user, data }) => {
      const teams = targetTeams(user, data.teams),
        d = { ...details(data), info: '' };
      if (typeof data.lines !== 'string') throw bad('Paste at least one motion.');
      const lines = data.lines
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(Boolean);
      if (!lines.length) throw bad('Paste at least one motion.');
      if (lines.length > MOTION.import) throw bad(`Import at most ${MOTION.import} motions at a time.`);
      lines.forEach(l => FIELD.motion(l));
      let added = 0,
        skipped = 0;
      // Each team is checked on its own, because the same motion may be new to one and already in another
      const plan = teams.map(t => {
        const seen = new Set(all('SELECT text FROM motions WHERE team_id = ?', t.id).map(m => same(m.text))),
          fresh = [];
        for (const l of lines)
          if (seen.has(same(l))) skipped++;
          else {
            seen.add(same(l));
            fresh.push(l);
          }
        if (count(t) + fresh.length > MOTION.max) throw full();
        added += fresh.length;
        return [t, fresh];
      });
      tx(() => plan.forEach(([t, fresh]) => fresh.forEach(l => add(t, l, d))));
      return { added, skipped };
    },
    body: 'long',
  },
  {
    method: 'PATCH',
    path: /^\/api\/motions\/(\d+)$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const [m] = managedRow('motions', user, params[1]);
      const text = FIELD.motion(data.text),
        d = details(data);
      run(
        'UPDATE motions SET text = ?, info = ?, category = ?, level = ?, format = ?, source = ? WHERE id = ?',
        text,
        d.info,
        d.category,
        d.level,
        d.format,
        d.source,
        m.id,
      );
      return {};
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/motions\/(\d+)$/,
    access: 'user',
    handle: ({ user, params }) => {
      const [m] = managedRow('motions', user, params[1]);
      run('DELETE FROM motions WHERE id = ?', m.id);
      return {};
    },
  },
  // Pupils for themselves; the coach and admins for any pupil. { date: null } clears the mark.
  {
    method: 'PUT',
    path: /^\/api\/motions\/(\d+)\/practised\/(\d+)$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const [m, t] = row('motions', user, params[1]),
        who = idOf(params[2]);
      if (!isSpeaker(t.id, who)) throw missing();
      if (who !== user.id && !manages(user, t)) throw denied();
      if (data.date === null) run('DELETE FROM motion_practice WHERE motion_id = ? AND user_id = ?', m.id, who);
      else
        run(
          'INSERT INTO motion_practice VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET date = excluded.date',
          m.id,
          who,
          date(data.date),
        );
      return {};
    },
  },
];

module.exports = { routes };
