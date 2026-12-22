'use strict';
// Motions from outside the bank: those of Debate Directory, and those of the team's speeches. People can mark them as
// practised too; such a mark belongs to the motion's text.
const { all, run, idList } = require('../db');
const { date, FIELD } = require('../checks');
const directory = require('../directory/motions');
const { teamFor, manages, seesAll, pupilFor, pupilsOf } = require('../teams/access');
const { keyOf } = require('./key');
const { weakTypes } = require('./weak-types');

const PAGE = 100; // motions in one answer

// Practised marks on motions outside the bank, by the motion's text, for the team's pupils that the reader may see
function marksOf(user, t) {
  const pupils = pupilsOf(t.id),
    shown = seesAll(user, t) ? pupils : pupils.filter(p => p === user.id),
    out = {};
  if (!shown.length) return out;
  for (const r of all(
    'SELECT user_id, key, date FROM motion_marks WHERE user_id IN (SELECT value FROM json_each(?))',
    idList(shown),
  ))
    (out[r.key] ??= {})[r.user_id] = r.date;
  return out;
}
const withMarks = (m, marks) => ({
  key: m.key,
  text: m.text,
  types: m.types,
  tournament: m.tournament,
  date: m.date,
  round: m.round,
  practised: marks[m.key] || {},
});
// Debate Directory's motions after the search and the type filter. weak: only motions of these types (Tough motion).
function search(motions, q, type, weak) {
  const words = String(q || '')
    .toLowerCase()
    .trim();
  return motions.filter(
    m =>
      (!type || m.types.includes(type)) &&
      (!weak || m.types.some(t => weak.includes(t))) &&
      (!words || m.key.includes(words) || m.tournamentKey.includes(words)),
  );
}
// The motions of speeches: a speaker's own; for the coach and admins, those of the team's pupils
function speechMotions(user, t) {
  const people = manages(user, t) ? pupilsOf(t.id) : [user.id];
  const types = directory.motions().typesOf, // Debate Directory's types, when it has the same motion
    marks = marksOf(user, t),
    seen = new Set();
  return all(
    `SELECT motion, tournament, tournament_date, round FROM speeches WHERE motion <> ''
    AND user_id IN (SELECT value FROM json_each(?)) ORDER BY tournament_date DESC, id DESC`,
    idList(people),
  )
    .map(s => ({ ...s, key: keyOf(s.motion), text: s.motion, date: s.tournament_date }))
    .filter(s => !seen.has(s.key) && seen.add(s.key))
    .map(s => withMarks({ ...s, types: types.get(s.key) || [] }, marks));
}

const routes = [
  // Debate Directory's motions, a page at a time, newest first. Asking for them is what starts the weekly download.
  {
    method: 'GET',
    path: '/api/teams/:team/dd-motions',
    access: 'user',
    handle: ({ user, params, query }) => {
      const t = teamFor(user, params.team),
        dd = directory.motions();
      if (dd.state !== 'ready') return { state: dd.state, types: [], total: 0, motions: [] };
      const list = search(dd.list, query.get('q'), query.get('type')),
        from = Math.max(0, Math.min(1e6, Number(query.get('offset')) || 0)),
        marks = marksOf(user, t);
      return {
        state: 'ready',
        built: dd.built,
        types: dd.types,
        total: list.length,
        motions: list.slice(from, from + PAGE).map(m => withMarks(m, marks)),
      };
    },
  },
  // One of them at random, within the search and type; with tough=1, only of the reader's weak motion types
  {
    method: 'GET',
    path: '/api/teams/:team/dd-motions/pick',
    access: 'user',
    handle: ({ user, params, query }) => {
      const t = teamFor(user, params.team),
        dd = directory.motions();
      if (dd.state !== 'ready') return { motion: null };
      const weak = query.get('tough') ? weakTypes(user, t).types : null;
      let list = search(dd.list, query.get('q'), query.get('type'), weak);
      if (list.length > 1) list = list.filter(m => m.key !== query.get('not')); // never the same one twice in a row
      const m = list[Math.floor(Math.random() * list.length)];
      return { motion: m ? withMarks(m, marksOf(user, t)) : null };
    },
  },
  {
    method: 'GET',
    path: '/api/teams/:team/speech-motions',
    access: 'user',
    handle: ({ user, params }) => ({ motions: speechMotions(user, teamFor(user, params.team)) }),
  },
  // A practised mark on a motion outside the bank. Pupils for themselves; the coach and admins for any pupil.
  {
    method: 'PUT',
    path: '/api/teams/:team/motion-marks/:user',
    access: 'user',
    handle: ({ user, params, data }) => {
      const t = teamFor(user, params.team),
        who = pupilFor(user, t, params.user);
      const key = keyOf(FIELD.motion(data.text));
      if (data.date === null) run('DELETE FROM motion_marks WHERE user_id = ? AND key = ?', who, key);
      else
        run(
          'INSERT INTO motion_marks VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET date = excluded.date',
          who,
          key,
          date(data.date),
        );
      return {};
    },
  },
];

module.exports = { routes };
