'use strict';
// Teams, skills, debates and materials
const { get, all, run, tx } = require('../db');
const mail = require('../mail');
const { Fail, bad, denied, missing, link, anyDate, date, email, idOf, FIELD } = require('./common');
const { attempts, addAttempt } = require('./sessions');
const { isSpeaker, teamFor, manages, seesAll, managed, row, managedRow, targetTeams, libraryOf } = require('./access');
const records = require('./records');
const { materialFile } = require('./refs');
const { LEVEL, SIZE, SHARE } = require('../public/rules.js');

function deleteTeam(id) {
  run('DELETE FROM teams WHERE id = ?', id);
  return {};
} // speeches belong to the speakers, so they stay
/* ---------- views ---------- */
// A team's or group's coach and pupils. With a viewer, a group's student sees only themselves in the list; size counts everyone.
function people(t, emails, viewer) {
  const list = all(
    'SELECT u.id, u.name, u.username email FROM team_speakers s JOIN users u ON u.id = s.user_id WHERE s.team_id = ? ORDER BY s.slot',
    t.id,
  );
  return {
    id: t.id,
    name: t.name,
    kind: t.kind || 'team',
    size: list.length,
    coach: get('SELECT id, name FROM users WHERE id = ?', t.coach_id),
    speakers: list
      .filter(s => !viewer || seesAll(viewer, t) || s.id === viewer.id)
      .map(s => (emails ? s : { id: s.id, name: s.name })), // only the coach and admins see email addresses
  };
}
const myTeams = u =>
  (u.role === 'admin'
    ? all('SELECT * FROM teams ORDER BY name')
    : all(
        'SELECT * FROM teams WHERE coach_id = ? OR id IN (SELECT team_id FROM team_speakers WHERE user_id = ?) ORDER BY name',
        u.id,
        u.id,
      )
  ).map(t => ({ ...people(t, manages(u, t), u), manage: manages(u, t) }));
function teamView(user, t) {
  const who = people(t, manages(user, t), user),
    shown = new Set(who.speakers.map(s => s.id)); // a group's student gets only their own levels and ticks
  const levels = all(
    'SELECT l.* FROM skill_levels l JOIN skills s ON s.id = l.skill_id WHERE s.team_id = ?',
    t.id,
  ).filter(r => shown.has(r.user_id));
  const done = all('SELECT c.* FROM completions c JOIN items i ON i.id = c.item_id WHERE i.team_id = ?', t.id).filter(
    r => shown.has(r.user_id),
  );
  const group = (rows, key, val) => {
    const m = {};
    for (const r of rows) (m[r[key]] ??= {})[r.user_id] = val(r);
    return m;
  };
  const L = group(levels, 'skill_id', r => ({ level: r.level, note: r.note })),
    D = group(done, 'item_id', r => r.date);
  // file: the kind of file ('pdf', 'md' or 'txt') of a material that is a reference file
  const items = all(
    `SELECT i.*, f.type file FROM items i LEFT JOIN refs r ON r.id = i.ref_id LEFT JOIN ref_files f ON f.id = r.file_id
    WHERE i.team_id = ? ORDER BY i.id DESC`,
    t.id,
  ).map(i => ({
    ...i,
    done: D[i.id] || {},
  }));
  return {
    ...who,
    manage: manages(user, t),
    // A group has no skills
    skills:
      who.kind === 'group'
        ? []
        : all('SELECT id, name FROM skills WHERE team_id = ? ORDER BY id', t.id).map(s => ({
            ...s,
            levels: L[s.id] || {},
          })),
    records: records.directoryOn ? Object.fromEntries(who.speakers.map(s => [s.id, records.recordOf(s.id)])) : null,
    debates: items.filter(i => i.kind === 'debate'),
    materials: items.filter(i => i.kind === 'material'),
  };
}

/* ---------- team and account helpers ---------- */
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
  const saved = tx(() => {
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
        libraryOf(coach);
    } else {
      id = Number(run('INSERT INTO teams (name, coach_id, kind) VALUES (?, ?, ?)', name, coach, kind).lastInsertRowid);
      // A new team starts with its own copy of the default skills, in their order. Later changes to the defaults do not reach it.
      if (kind === 'team')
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
    if (!u) throw bad(`No speaker account uses ${e}. Ask them to sign up as a speaker first.`);
    return u.id;
  };
  return { ...b, speakers: listed(b, 'speakers', 'speaker').map(speaker) };
}
const coachOnly = user => {
  if (user.role !== 'coach') throw denied();
};
// share: '' for the team only, 'public' or 'users' to show it on the coach's page of shared materials too
// A learning material with a file has the file's id in b.file; its link holds the file's title, checked per team in withFile
const fileOf = (kind, b) => (kind === 'material' && b.file != null && b.file !== '' ? b.file : null);
function itemFields(kind, b) {
  const share = b.share ?? '';
  if (!SHARE.includes(share)) throw bad('Choose who can see it.');
  return [
    fileOf(kind, b) ? '' : link(b.link, kind === 'debate'),
    kind === 'debate' ? FIELD.motion(b.motion) : '',
    FIELD.comment.optional(b.comment),
    b.due ? anyDate(b.due) : '',
    share,
  ];
}
// The fields for one team: a file must be one that this team may use, and its title becomes the material's link text
function withFile(kind, b, f, t) {
  const id = fileOf(kind, b);
  if (!id) return [...f, null];
  const r = materialFile(t, id);
  return [r.title.slice(0, 2000), ...f.slice(1), r.id];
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
      if (teams.some(t => t.kind === 'group')) throw bad('Groups have no skills.');
      tx(() => teams.forEach(t => run('INSERT INTO skills (team_id, name) VALUES (?, ?)', t.id, name)));
      return {};
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/skills\/(\d+)$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const [s] = managedRow('skills', user, params[1]);
      run('UPDATE skills SET name = ? WHERE id = ?', FIELD.skill(data.name), s.id);
      return {};
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/skills\/(\d+)$/,
    access: 'user',
    handle: ({ user, params }) => {
      const [s] = managedRow('skills', user, params[1]);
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
        teams.forEach(t => {
          run(
            'INSERT INTO items (team_id, kind, link, motion, comment, due, share, ref_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            t.id,
            data.kind,
            ...withFile(data.kind, data, f, t),
          );
          if (f[4]) libraryOf(t.coach_id);
        }),
      );
      return {};
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/items\/(\d+)$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const [i, t] = managedRow('items', user, params[1]);
      const f = itemFields(i.kind, data);
      run(
        'UPDATE items SET link = ?, motion = ?, comment = ?, due = ?, share = ?, ref_id = ? WHERE id = ?',
        ...withFile(i.kind, data, f, t),
        i.id,
      );
      if (f[4]) libraryOf(t.coach_id);
      return {};
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/items\/(\d+)$/,
    access: 'user',
    handle: ({ user, params }) => {
      const [i] = managedRow('items', user, params[1]);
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
