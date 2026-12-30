'use strict';
// Teams and groups: who is in them, and creating, changing and deleting them
const { get, all, run, tx, idList, added } = require('../db');
const { forNewTeams } = require('../admin/sections');
const { smtp } = require('../config');
const { bad, denied } = require('../errors');
const { email, idOf, FIELD } = require('../checks');
const { SIZE } = require('../../public/rules.js');
const tries = require('../accounts/tries');
const { ensureLibrary } = require('../sharing/visibility');
const { isSpeaker, manages, managed, seesAll } = require('./access');

/* ---------- views ---------- */
// The coach and pupils of some teams, read with two queries however many teams there are. see(team) says what the viewer
// gets to know: { emails, only }. emails: the coach and admins see email addresses. only: a group's student sees only
// themselves in the list (their id); size counts everyone.
function peopleOf(teams, see) {
  const coaches = new Map(
    all(
      'SELECT id, name FROM users WHERE id IN (SELECT value FROM json_each(?))',
      idList(teams.map(t => t.coach_id)),
    ).map(c => [c.id, c]),
  );
  const pupils = Map.groupBy(
    all(
      `SELECT s.team_id, u.id, u.name, u.username email FROM team_speakers s JOIN users u ON u.id = s.user_id
      WHERE s.team_id IN (SELECT value FROM json_each(?)) ORDER BY s.team_id, s.slot`,
      idList(teams.map(t => t.id)),
    ),
    p => p.team_id,
  );
  return teams.map(t => {
    const list = pupils.get(t.id) || [],
      { emails, only } = see(t);
    return {
      id: t.id,
      name: t.name,
      kind: t.kind,
      size: list.length,
      coach: coaches.get(t.coach_id),
      speakers: list
        .filter(p => !only || p.id === only)
        .map(p => ({ id: p.id, name: p.name, ...(emails ? { email: p.email } : {}) })),
    };
  });
}
const seenBy = user => t => ({ emails: manages(user, t), only: seesAll(user, t) ? null : user.id });
const people = (user, t) => peopleOf([t], seenBy(user))[0];
function myTeams(user) {
  const teams =
    user.role === 'admin'
      ? all('SELECT * FROM teams ORDER BY name')
      : all(
          'SELECT * FROM teams WHERE coach_id = ? OR id IN (SELECT team_id FROM team_speakers WHERE user_id = ?) ORDER BY name',
          user.id,
          user.id,
        );
  return peopleOf(teams, seenBy(user)).map((t, i) => ({ ...t, manage: manages(user, teams[i]) }));
}
// Every team and group, for the control panel
const allTeams = () => peopleOf(all('SELECT * FROM teams ORDER BY name'), () => ({ emails: true, only: null }));

/* ---------- creating and changing ---------- */
const kindOf = v => {
  if (v == null || v === '') return 'team';
  if (!Object.hasOwn(SIZE, v)) throw bad('Choose team or group.');
  return v;
};
const tooMany = kind =>
  bad(kind === 'group' ? 'A group has from 5 to 30 students.' : 'A team has from 1 to 5 speakers.');
// The pupils in a request: a list, or (as before version 1.23) speaker1, speaker2 … or email1, email2 …
function listed(b, list, one) {
  let v = b[list];
  if (typeof v === 'string') v = v.split(/[\s,;]+/);
  if (!Array.isArray(v)) {
    v = [];
    for (let i = 1; i <= SIZE.group.max + 1; i++) if (b[one + i] != null && b[one + i] !== '') v.push(b[one + i]);
  }
  v = v.filter(x => x != null && x !== '');
  if (v.length > SIZE.group.max) throw bad('A group has from 5 to 30 students.');
  return v;
}
// A team's kind is chosen when it is created and stays the same
function saveTeam(id, b) {
  const name = FIELD.teamName(b.name),
    coach = idOf(b.coach),
    kind = id ? get('SELECT kind FROM teams WHERE id = ?', id).kind : kindOf(b.kind),
    s = b.speakers.map(idOf);
  if (new Set(s).size !== s.length) throw bad('The same pupil is listed twice.');
  if (s.length < SIZE[kind].min || s.length > SIZE[kind].max) throw tooMany(kind);
  if (!['coach', 'admin'].includes(get('SELECT role FROM users WHERE id = ?', coach)?.role))
    throw bad('The coach must have the coach or admin role.');
  for (const x of s)
    if (get('SELECT role FROM users WHERE id = ?', x)?.role !== 'speaker')
      throw bad('Every pupil must have the speaker role.');
  if (get('SELECT 1 x FROM teams WHERE name = ? COLLATE NOCASE AND coach_id = ? AND id <> ?', name, coach, id || 0))
    throw bad('This coach already has a team with that name.');
  return tx(() => {
    if (id) {
      run('UPDATE teams SET name = ?, coach_id = ? WHERE id = ?', name, coach, id);
      // A new coach takes over the team's debates, materials and files, and those shared outside the team move to their page
      if (
        get(
          "SELECT 1 x FROM items WHERE team_id = ? AND share <> '' UNION ALL SELECT 1 FROM refs WHERE team_id = ? AND share <> ''",
          id,
          id,
        )
      )
        ensureLibrary(coach);
    } else {
      const sql = 'INSERT INTO teams (name, coach_id, kind, sections) VALUES (?, ?, ?, ?)';
      id = added(run(sql, name, coach, kind, forNewTeams()));
      // A new team starts with its own copy of the default skills, in their order. Later changes to the defaults do not reach it.
      if (kind === 'team')
        run('INSERT INTO skills (team_id, name) SELECT ?, name FROM default_skills ORDER BY place, id', id);
    }
    run('DELETE FROM team_speakers WHERE team_id = ?', id);
    s.forEach((x, i) => run('INSERT INTO team_speakers VALUES (?, ?, ?)', id, i + 1, x));
    return { id };
  });
}
const noAccount = e => bad(`No speaker account uses ${e}. Ask them to sign up as a speaker first.`);
// Coaches name their pupils by exact email, so they cannot browse everyone's accounts
function coachTeam(user, b, team) {
  const key = 'find|' + user.id;
  const find = v => {
    const e = email(v);
    tries.limit(key, 30, 'Too many emails without an account. Try again in 15 minutes.');
    const u = get("SELECT id, verified FROM users WHERE username = ? AND role = 'speaker'", e);
    if (!u) throw noAccount(e);
    tries.undo(key); // only emails without an account count
    if (smtp.on && !u.verified && !(team && isSpeaker(team.id, u.id)))
      throw bad(
        `${e} is not confirmed yet. Ask them to open the link in the email they got, or to sign in and ask for a new one.`,
      );
    return u.id;
  };
  const kind = team ? team.kind : kindOf(b.kind),
    emails = listed(b, 'emails', 'email');
  // The number is checked before the accounts are looked up, so a long wrong list does not count as many tries
  if (emails.length < SIZE[kind].min || emails.length > SIZE[kind].max) throw tooMany(kind);
  return { name: FIELD.teamName(b.name), coach: user.id, kind, speakers: emails.map(find) };
}
// Admins choose each speaker from the list or type their email. Unlike coaches, they may add speakers who have not confirmed their address yet.
function adminTeam(b) {
  const speaker = v => {
    if (typeof v !== 'string' || !v.includes('@')) return v;
    const e = email(v),
      u = get("SELECT id FROM users WHERE username = ? AND role = 'speaker'", e);
    if (!u) throw noAccount(e);
    return u.id;
  };
  return { ...b, speakers: listed(b, 'speakers', 'speaker').map(speaker) };
}
// Speeches belong to the speakers, so they stay
function deleteTeam(id) {
  run('DELETE FROM teams WHERE id = ?', id);
  return {};
}
const coachOnly = user => {
  if (user.role !== 'coach') throw denied();
};

// Coaches create and run their own teams. The admin's routes are in admin/teams.js.
const routes = [
  {
    method: 'POST',
    path: '/api/teams',
    access: 'user',
    handle: ({ user, data }) => {
      coachOnly(user);
      return saveTeam(0, coachTeam(user, data));
    },
  },
  {
    method: 'PATCH',
    path: '/api/teams/:team',
    access: 'user',
    handle: ({ user, params, data }) => {
      const t = managed(user, params.team);
      coachOnly(user);
      return saveTeam(t.id, coachTeam(user, data, t));
    },
  },
  {
    method: 'DELETE',
    path: '/api/teams/:team',
    access: 'user',
    handle: ({ user, params }) => deleteTeam(managed(user, params.team).id),
  },
];

module.exports = { people, myTeams, allTeams, saveTeam, adminTeam, deleteTeam, routes };
