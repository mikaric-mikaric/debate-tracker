'use strict';
// The motion bank: motions a coach collects for a team or group, with an optional info slide, a category, a level and a format.
// Everyone in the team sees the bank; the coach and admins add, import, change and delete motions. Each pupil marks the motions
// they practised, and the coach and admins can mark them for any pupil. In a group, a student sees only their own marks.
const { get, all, run, tx } = require('../db');
const { bad, denied, missing, date, idOf, FIELD } = require('./common');
const { isSpeaker, teamFor, manages, seesAll, row, managedRow, targetTeams } = require('./access');
const { MOTION } = require('../public/rules.js');
const { ddMotions, recordOf } = require('./records');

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

/* ---------- motions from outside the bank: Debate Directory, and the motions of speeches ---------- */
const PAGE = 100;
const keyOf = t => same(String(t).trim());
// Practised marks on motions outside the bank, by the motion's text, for the team's pupils that the reader may see
function marksOf(user, t) {
  const pupils = all('SELECT user_id FROM team_speakers WHERE team_id = ?', t.id).map(p => p.user_id),
    shown = seesAll(user, t) ? pupils : pupils.filter(p => p === user.id),
    out = {};
  if (!shown.length) return out;
  for (const r of all(
    'SELECT user_id, key, date FROM motion_marks WHERE user_id IN (SELECT value FROM json_each(?))',
    JSON.stringify(shown),
  ))
    (out[r.key] ??= {})[r.user_id] = r.date;
  return out;
}
// Debate Directory's motion types, by the motion's text, so a speech's motion gets its types when the site has it
let typeIndex = { from: null, map: new Map() };
function typesByText(dd) {
  if (typeIndex.from !== dd) {
    const map = new Map();
    for (const m of dd.list)
      if (!map.has(keyOf(m[0])))
        map.set(
          keyOf(m[0]),
          m[1].map(n => dd.tags[n]),
        );
    typeIndex = { from: dd, map };
  }
  return typeIndex.map;
}
const ddRow = (dd, m, marks) => ({
  key: keyOf(m[0]),
  text: m[0],
  types: m[1].map(n => dd.tags[n]),
  tournament: m[2],
  date: m[3],
  round: m[4],
  practised: marks[keyOf(m[0])] || {},
});
// The list after the search and the type filter; weak: only motions of these types (Tough motion)
function ddFiltered(dd, q, type, weak) {
  const query = String(q || '')
      .toLowerCase()
      .trim(),
    want = type ? dd.tags.indexOf(String(type)) : -1,
    weakTags = weak ? new Set(weak.map(w => dd.tags.indexOf(w)).filter(n => n >= 0)) : null;
  if (type && want < 0) return [];
  return dd.list.filter(
    m =>
      (want < 0 || m[1].includes(want)) &&
      (!weakTags || m[1].some(n => weakTags.has(n))) &&
      (!query || m[0].toLowerCase().includes(query) || m[2].toLowerCase().includes(query)),
  );
}
// Debate Directory's motion types mapped to the bank's categories, so Tough motion also works on the bank
const CATEGORY = [
  ['economics', /econom|business|financ/],
  ['politics', /politic|government|democra/],
  ['ir', /international|foreign|global|war|geopolit/],
  ['philosophy', /philosoph/],
  ['ethics', /ethic|moral/],
  ['social', /social|welfare|health|family/],
  ['science', /scien|tech/],
  ['education', /educat|school/],
  ['gender', /gender|feminis|lgbt/],
  ['religion', /relig/],
  ['environment', /environ|climate|animal/],
  ['culture', /culture|media|art|entertain/],
  ['law', /law|justice|crime|criminal/],
  ['sport', /sport/],
];
const categoryOf = type => CATEGORY.find(([, r]) => r.test(String(type).toLowerCase()))?.[0];
// Motion types where the reader does worse than expected on Debate Directory: a speaker's own, or for a coach the
// average of the team's pupils who have a record. why says why there are none: 'none' (no record) or 'strong'.
function weakTypes(user, t) {
  const people = isSpeaker(t.id, user.id)
    ? [user.id]
    : all('SELECT user_id FROM team_speakers WHERE team_id = ?', t.id).map(p => p.user_id);
  const sums = new Map();
  let found = 0;
  for (const id of people) {
    const r = recordOf(id);
    if (r.status !== 'found') continue;
    found++;
    for (const m of r.motions || []) {
      const a = sums.get(m.type) || { n: 0, sum: 0 };
      a.n++;
      a.sum += m.diff;
      sums.set(m.type, a);
    }
  }
  const types = [...sums]
    .map(([type, a]) => ({ type, diff: a.sum / a.n }))
    .filter(x => x.diff < 0)
    .sort((a, b) => a.diff - b.diff)
    .map(x => x.type);
  return {
    types,
    categories: [...new Set(types.map(categoryOf).filter(Boolean))],
    why: !found ? 'none' : types.length ? '' : 'strong',
  };
}
// The motions of speeches: a speaker's own; for the coach and admins, those of the team's pupils
function speechMotions(user, t) {
  const people = manages(user, t)
    ? all('SELECT user_id FROM team_speakers WHERE team_id = ?', t.id).map(p => p.user_id)
    : [user.id];
  const dd = ddMotions(),
    types = dd.status === 'ready' ? typesByText(dd.data) : new Map(),
    marks = marksOf(user, t),
    seen = new Set();
  return all(
    `SELECT motion, tournament, tournament_date, round FROM speeches WHERE motion <> ''
    AND user_id IN (SELECT value FROM json_each(?)) ORDER BY tournament_date DESC, id DESC`,
    JSON.stringify(people),
  )
    .filter(s => !seen.has(keyOf(s.motion)) && seen.add(keyOf(s.motion)))
    .map(s => ({
      key: keyOf(s.motion),
      text: s.motion,
      types: types.get(keyOf(s.motion)) || [],
      tournament: s.tournament,
      date: s.tournament_date,
      round: s.round,
      practised: marks[keyOf(s.motion)] || {},
    }));
}
const query = req => new URL(req.url, 'http://x').searchParams;

const routes = [
  // Debate Directory's motions, a page at a time, newest first. Asking for them is what starts the weekly download.
  {
    method: 'GET',
    path: /^\/api\/teams\/(\d+)\/dd-motions$/,
    access: 'user',
    handle: ({ req, user, params }) => {
      const t = teamFor(user, params[1]),
        q = query(req),
        dd = ddMotions();
      if (dd.status !== 'ready') return { state: dd.status, types: [], total: 0, motions: [] };
      const list = ddFiltered(dd.data, q.get('q'), q.get('type')),
        from = Math.max(0, Math.min(1e6, Number(q.get('offset')) || 0)),
        marks = marksOf(user, t);
      return {
        state: 'ready',
        built: dd.data.built,
        types: [...new Set(dd.data.list.flatMap(m => m[1]))].map(n => dd.data.tags[n]).sort(),
        total: list.length,
        motions: list.slice(from, from + PAGE).map(m => ddRow(dd.data, m, marks)),
      };
    },
  },
  // One of them at random, within the search and type; with tough=1, only of the reader's weak motion types
  {
    method: 'GET',
    path: /^\/api\/teams\/(\d+)\/dd-motions\/pick$/,
    access: 'user',
    handle: ({ req, user, params }) => {
      const t = teamFor(user, params[1]),
        q = query(req),
        dd = ddMotions();
      if (dd.status !== 'ready') return { motion: null };
      const weak = q.get('tough') ? weakTypes(user, t).types : null;
      let list = ddFiltered(dd.data, q.get('q'), q.get('type'), weak);
      if (list.length > 1) list = list.filter(m => keyOf(m[0]) !== q.get('not')); // never the same one twice in a row
      const m = list[Math.floor(Math.random() * list.length)];
      return { motion: m ? ddRow(dd.data, m, marksOf(user, t)) : null };
    },
  },
  {
    method: 'GET',
    path: /^\/api\/teams\/(\d+)\/speech-motions$/,
    access: 'user',
    handle: ({ user, params }) => ({ motions: speechMotions(user, teamFor(user, params[1])) }),
  },
  {
    method: 'GET',
    path: /^\/api\/teams\/(\d+)\/weak-types$/,
    access: 'user',
    handle: ({ user, params }) => weakTypes(user, teamFor(user, params[1])),
  },
  // A practised mark on a motion outside the bank. Pupils for themselves; the coach and admins for any pupil.
  {
    method: 'PUT',
    path: /^\/api\/teams\/(\d+)\/motion-marks\/(\d+)$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const t = teamFor(user, params[1]),
        who = idOf(params[2]);
      if (!isSpeaker(t.id, who)) throw missing();
      if (who !== user.id && !manages(user, t)) throw denied();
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
