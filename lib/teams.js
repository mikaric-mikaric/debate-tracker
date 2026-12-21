'use strict';
// Teams, skills, debates and materials
const { get, all, run, tx } = require('../db');
const mail = require('../mail');
const { Fail, bad, denied, missing, link, anyDate, date, email, idOf, FIELD } = require('./common');
const { attempts, addAttempt } = require('./sessions');
const { isSpeaker, teamFor, manages, managed, row, targetTeams } = require('./access');
const records = require('./records');
const { LEVEL } = require('../public/rules.js');

function deleteTeam(id) {
  run('DELETE FROM teams WHERE id = ?', id);
  return {};
} // speeches belong to the speakers, so they stay
/* ---------- views ---------- */
const people = (t, emails) => ({
  id: t.id,
  name: t.name,
  coach: get('SELECT id, name FROM users WHERE id = ?', t.coach_id),
  speakers: all(
    'SELECT u.id, u.name, u.username email FROM team_speakers s JOIN users u ON u.id = s.user_id WHERE s.team_id = ? ORDER BY s.slot',
    t.id,
  ).map(s => (emails ? s : { id: s.id, name: s.name })), // only the coach and admins see email addresses
});
const myTeams = u =>
  (u.role === 'admin'
    ? all('SELECT * FROM teams ORDER BY name')
    : all(
        'SELECT * FROM teams WHERE coach_id = ? OR id IN (SELECT team_id FROM team_speakers WHERE user_id = ?) ORDER BY name',
        u.id,
        u.id,
      )
  ).map(t => ({ ...people(t, manages(u, t)), manage: manages(u, t) }));
function teamView(user, t) {
  const levels = all('SELECT l.* FROM skill_levels l JOIN skills s ON s.id = l.skill_id WHERE s.team_id = ?', t.id);
  const done = all('SELECT c.* FROM completions c JOIN items i ON i.id = c.item_id WHERE i.team_id = ?', t.id);
  const group = (rows, key, val) => {
    const m = {};
    for (const r of rows) (m[r[key]] ??= {})[r.user_id] = val(r);
    return m;
  };
  const L = group(levels, 'skill_id', r => ({ level: r.level, note: r.note })),
    D = group(done, 'item_id', r => r.date);
  const items = all('SELECT * FROM items WHERE team_id = ? ORDER BY id DESC', t.id).map(i => ({
    ...i,
    done: D[i.id] || {},
  }));
  return {
    ...people(t, manages(user, t)),
    manage: manages(user, t),
    skills: all('SELECT id, name FROM skills WHERE team_id = ? ORDER BY id', t.id).map(s => ({
      ...s,
      levels: L[s.id] || {},
    })),
    records: records.directoryOn
      ? Object.fromEntries(people(t).speakers.map(s => [s.id, records.recordOf(s.id)]))
      : null,
    debates: items.filter(i => i.kind === 'debate'),
    materials: items.filter(i => i.kind === 'material'),
  };
}

/* ---------- team and account helpers ---------- */
function saveTeam(id, b) {
  const name = FIELD.teamName(b.name),
    coach = idOf(b.coach),
    s = [idOf(b.speaker1), idOf(b.speaker2)];
  if (s[0] === s[1]) throw bad('Choose two different speakers.');
  if (!['coach', 'admin'].includes(get('SELECT role FROM users WHERE id = ?', coach)?.role))
    throw bad('The coach must have the coach or admin role.');
  for (const x of s)
    if (get('SELECT role FROM users WHERE id = ?', x)?.role !== 'speaker')
      throw bad('Both speakers must have the speaker role.');
  if (get('SELECT 1 x FROM teams WHERE name = ? COLLATE NOCASE AND coach_id = ? AND id <> ?', name, coach, id || 0))
    throw bad('This coach already has a team with that name.');
  const saved = tx(() => {
    if (id) run('UPDATE teams SET name = ?, coach_id = ? WHERE id = ?', name, coach, id);
    else {
      id = Number(run('INSERT INTO teams (name, coach_id) VALUES (?, ?)', name, coach).lastInsertRowid);
      // A new team starts with its own copy of the default skills, in their order. Later changes to the defaults do not reach it.
      run('INSERT INTO skills (team_id, name) SELECT ?, name FROM default_skills ORDER BY place, id', id);
    }
    run('DELETE FROM team_speakers WHERE team_id = ?', id);
    s.forEach((x, i) => run('INSERT INTO team_speakers VALUES (?, ?, ?)', id, i + 1, x));
    return { id };
  });
  return saved;
}
// Coaches name their pupils by exact email, so they cannot browse everyone's accounts
function coachTeam(user, b, team) {
  const key = 'find|' + user.id;
  const find = v => {
    if (attempts(key) >= 30) throw new Fail(429, 'Too many emails without an account. Try again in 15 minutes.');
    const e = email(v),
      u = get("SELECT id, verified FROM users WHERE username = ? AND role = 'speaker'", e);
    if (!u) {
      addAttempt(key);
      throw bad(`No speaker account uses ${e}. Ask them to sign up as a speaker first.`);
    }
    if (mail.on && !u.verified && !(team && isSpeaker(team.id, u.id)))
      throw bad(
        `${e} is not confirmed yet. Ask them to open the link in the email they got, or to sign in and ask for a new one.`,
      );
    return u.id;
  };
  return { name: FIELD.teamName(b.name), coach: user.id, speaker1: find(b.email1), speaker2: find(b.email2) };
}
// Admins choose each speaker from the list or type their email. Unlike coaches, they may add speakers who have not confirmed their address yet.
function adminTeam(b) {
  const speaker = v => {
    if (typeof v !== 'string' || !v.includes('@')) return v;
    const e = email(v),
      u = get("SELECT id FROM users WHERE username = ? AND role = 'speaker'", e);
    if (!u) throw bad(`No speaker account uses ${e}. Ask them to sign up as a speaker first.`);
    return u.id;
  };
  return { ...b, speaker1: speaker(b.speaker1), speaker2: speaker(b.speaker2) };
}
const coachOnly = user => {
  if (user.role !== 'coach') throw denied();
};
function itemFields(kind, b) {
  return [
    link(b.link, kind === 'debate'),
    kind === 'debate' ? FIELD.motion(b.motion) : '',
    FIELD.comment.optional(b.comment),
    b.due ? anyDate(b.due) : '',
  ];
}

const routes = [
  {
    method: 'GET',
    path: /^\/api\/teams\/(\d+)$/,
    access: 'user',
    handle: ({ user, params }) => teamView(user, teamFor(user, params[1])),
  },

  // Coaches create and run their own teams
  {
    method: 'POST',
    path: /^\/api\/teams$/,
    access: 'user',
    handle: ({ user, data }) => {
      coachOnly(user);
      return saveTeam(0, coachTeam(user, data));
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/teams\/(\d+)$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const t = managed(user, params[1]);
      coachOnly(user);
      return saveTeam(t.id, coachTeam(user, data, t));
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/teams\/(\d+)$/,
    access: 'user',
    handle: ({ user, params }) => deleteTeam(managed(user, params[1]).id),
  },

  // Coaches (own teams) and admins
  {
    method: 'POST',
    path: /^\/api\/skills$/,
    access: 'user',
    handle: ({ user, data }) => {
      const teams = targetTeams(user, data.teams),
        name = FIELD.skill(data.name);
      tx(() => teams.forEach(t => run('INSERT INTO skills (team_id, name) VALUES (?, ?)', t.id, name)));
      return {};
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/skills\/(\d+)$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const [s, t] = row('skills', user, params[1]);
      managed(user, t.id);
      run('UPDATE skills SET name = ? WHERE id = ?', FIELD.skill(data.name), s.id);
      return {};
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/skills\/(\d+)$/,
    access: 'user',
    handle: ({ user, params }) => {
      const [s, t] = row('skills', user, params[1]);
      managed(user, t.id);
      run('DELETE FROM skills WHERE id = ?', s.id);
      return {};
    },
  },
  {
    method: 'POST',
    path: /^\/api\/items$/,
    access: 'user',
    handle: ({ user, data }) => {
      const teams = targetTeams(user, data.teams);
      if (!['debate', 'material'].includes(data.kind)) throw bad('Unknown kind of item.');
      const f = itemFields(data.kind, data);
      tx(() =>
        teams.forEach(t =>
          run(
            'INSERT INTO items (team_id, kind, link, motion, comment, due) VALUES (?, ?, ?, ?, ?, ?)',
            t.id,
            data.kind,
            ...f,
          ),
        ),
      );
      return {};
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/items\/(\d+)$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const [i, t] = row('items', user, params[1]);
      managed(user, t.id);
      run(
        'UPDATE items SET link = ?, motion = ?, comment = ?, due = ? WHERE id = ?',
        ...itemFields(i.kind, data),
        i.id,
      );
      return {};
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/items\/(\d+)$/,
    access: 'user',
    handle: ({ user, params }) => {
      const [i, t] = row('items', user, params[1]);
      managed(user, t.id);
      run('DELETE FROM items WHERE id = ?', i.id);
      return {};
    },
  },

  // Speakers for themselves; the coach and admins for either speaker
  {
    method: 'PUT',
    path: /^\/api\/items\/(\d+)\/done\/(\d+)$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const [i, t] = row('items', user, params[1]),
        who = idOf(params[2]);
      if (!isSpeaker(t.id, who)) throw missing();
      if (who !== user.id && !manages(user, t)) throw denied();
      if (data.date === null) run('DELETE FROM completions WHERE item_id = ? AND user_id = ?', i.id, who);
      else
        run(
          'INSERT INTO completions VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET date = excluded.date',
          i.id,
          who,
          date(data.date),
        );
      return {};
    },
  },
  // Speakers for themselves; admins for anyone
  {
    method: 'PUT',
    path: /^\/api\/skills\/(\d+)\/levels\/(\d+)$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const [s, t] = row('skills', user, params[1]),
        who = idOf(params[2]);
      if (!isSpeaker(t.id, who)) throw missing();
      if (who !== user.id && user.role !== 'admin') throw denied();
      if (data.level !== null && !(Number.isInteger(data.level) && data.level >= LEVEL.min && data.level <= LEVEL.max))
        throw bad('The level must be from 1 to 10.');
      const note = FIELD.note.optional(data.note),
        before = get('SELECT level FROM skill_levels WHERE skill_id = ? AND user_id = ?', s.id, who)?.level ?? null;
      tx(() => {
        run(
          'INSERT INTO skill_levels VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET level = excluded.level, note = excluded.note',
          s.id,
          who,
          data.level,
          note,
        );
        // The calendar shows when a level changed. A change to the note alone is not a level change.
        if (before !== data.level)
          run(
            'INSERT INTO level_changes (skill_id, user_id, before, after, at) VALUES (?, ?, ?, ?, ?)',
            s.id,
            who,
            before,
            data.level,
            Date.now(),
          );
      });
      return {};
    },
  },
];

module.exports = { deleteTeam, people, myTeams, saveTeam, adminTeam, routes };
