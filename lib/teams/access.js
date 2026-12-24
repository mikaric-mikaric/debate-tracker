'use strict';
// Who may see and change what. Every permission rule of the site is in this file, so a new one belongs here too.
// Someone who may not even know that a thing exists is told that it is not found (404); someone who sees it but may not
// change it is told so (403).
const { get, all } = require('../db');
const { bad, denied, missing } = require('../errors');
const { idOf } = require('../checks');

/* ---------- teams and groups ---------- */
const isSpeaker = (teamId, userId) =>
  !!get('SELECT 1 x FROM team_speakers WHERE team_id = ? AND user_id = ?', teamId, userId);
function teamFor(user, id) {
  const t = get('SELECT * FROM teams WHERE id = ?', idOf(id));
  if (!t || !(user.role === 'admin' || t.coach_id === user.id || isSpeaker(t.id, user.id))) throw missing();
  return t;
}
const pupilsOf = teamId =>
  all('SELECT user_id FROM team_speakers WHERE team_id = ? ORDER BY slot', teamId).map(p => p.user_id);
const manages = (user, team) => user.role === 'admin' || (user.role === 'coach' && team.coach_id === user.id);
// In a team everyone sees everyone. In a group, each student sees only themselves; the coach and admins see all.
const seesAll = (user, team) => team.kind !== 'group' || manages(user, team);
// Only the team's coach and admins go on. People outside the team have already been told it is not found.
function managing(user, t) {
  if (!manages(user, t)) throw denied();
  return t;
}
const managed = (user, id) => managing(user, teamFor(user, id));
// A row of a team's table (skills, items, motions) and its team, for someone in that team
function row(table, user, id) {
  // table is always a fixed name from the calling file
  const r = get(`SELECT * FROM ${table} WHERE id = ?`, idOf(id));
  if (!r) throw missing();
  return [r, teamFor(user, r.team_id)];
}
// The same, for a change that only the team's coach and admins make
function managedRow(table, user, id) {
  const [r, t] = row(table, user, id);
  return [r, managing(user, t)];
}
function targetTeams(user, list) {
  if (!Array.isArray(list) || !list.length || list.length > 200) throw bad('Choose at least one team.');
  return [...new Set(list.map(idOf))].map(id => managed(user, id));
}
// Something that a pupil has for themselves, such as a tick or a mark on a motion: they change their own, and the coach and
// admins anyone's. Gives the pupil's id.
function pupilFor(user, t, id) {
  const who = idOf(id);
  if (!isSpeaker(t.id, who)) throw missing();
  if (who !== user.id && !manages(user, t)) throw denied();
  return who;
}

/* ---------- people ---------- */
// Whether this user coaches a team or group that the other person is in now
const coachOf = (user, owner) =>
  !!get(
    'SELECT 1 x FROM teams t JOIN team_speakers s ON s.team_id = t.id WHERE t.coach_id = ? AND s.user_id = ?',
    user.id,
    owner,
  );
const partnerOf = (user, owner) =>
  !!get(
    `SELECT 1 x FROM team_speakers a JOIN team_speakers b ON b.team_id = a.team_id JOIN teams t ON t.id = a.team_id
    WHERE t.kind = 'team' AND a.user_id = ? AND b.user_id = ?`,
    user.id,
    owner,
  );
// In one team or group together
const inSameTeam = (user, other) =>
  !!get(
    'SELECT 1 x FROM team_speakers a JOIN team_speakers b ON b.team_id = a.team_id WHERE a.user_id = ? AND b.user_id = ?',
    user.id,
    other,
  );
// Something of a person's own that only they and admins change
function selfOrAdmin(user, id) {
  if (idOf(id) !== user.id && user.role !== 'admin') throw denied();
  return idOf(id);
}

/* ---------- reference files ---------- */
// The coach of the file's team, admins, and the speaker who added it change it. by: that speaker; empty for a coach's file.
const mayChangeFile = (user, team, by) => manages(user, team) || (by != null && by === user.id);

/* ---------- speeches ---------- */
// A speech belongs to its speaker. They, their current teammates and coaches, and admins read it.
// People in the same group are not teammates: a group's students do not read each other's speeches.
// The speaker and their coaches change its details; the speaker writes the self-study note, the coach the feedback.
function mayOn(user, owner) {
  const admin = user.role === 'admin',
    own = user.id === owner,
    coach = coachOf(user, owner);
  return {
    read: admin || own || coach || partnerOf(user, owner),
    details: admin || own || coach,
    self: admin || own,
    coach: admin || coach,
    owner: admin || own,
  };
}
// A speech that this person may read, and may do what need names (a key of mayOn). Others are told it is not found.
function speechOf(user, id, need = 'read') {
  const s = get('SELECT * FROM speeches WHERE id = ?', idOf(id));
  if (!s) throw missing();
  const may = mayOn(user, s.user_id);
  if (!may.read) throw missing();
  if (!may[need]) throw denied();
  return s;
}

// A speech that someone uploaded without an account belongs to the browser they did it in, which has a secret in a cookie.
// Only that browser finds it here. Admins see and delete such speeches too: mayOn gives them everything, and others nothing.
function guestSpeechOf(secretHash, id) {
  const s = secretHash && get('SELECT * FROM speeches WHERE id = ? AND guest = ?', idOf(id), secretHash);
  if (!s) throw missing();
  return s;
}

/* ---------- planned tournaments ---------- */
// A planned tournament belongs to its speaker. They, their coaches and admins change it; anyone in the team sees it.
const mayPlan = (user, owner) => user.role === 'admin' || user.id === owner || coachOf(user, owner);

module.exports = {
  isSpeaker,
  pupilsOf,
  teamFor,
  manages,
  seesAll,
  managed,
  row,
  managedRow,
  targetTeams,
  pupilFor,
  selfOrAdmin,
  coachOf,
  inSameTeam,
  mayChangeFile,
  mayOn,
  speechOf,
  guestSpeechOf,
  mayPlan,
};
