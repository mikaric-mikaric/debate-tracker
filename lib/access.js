'use strict';
// Who may see and change what
const crypto = require('node:crypto');
const { get, run } = require('../db');
const { bad, denied, missing, idOf } = require('./common');

// A speech belongs to its speaker. They, their current teammates and coaches, and admins read it.
// People in the same group are not teammates: a group's students do not read each other's speeches.
// The speaker and their coaches change its details; the speaker writes the self-study note, the coach the feedback.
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

/* ---------- permissions ---------- */
const isSpeaker = (teamId, userId) =>
  !!get('SELECT 1 x FROM team_speakers WHERE team_id = ? AND user_id = ?', teamId, userId);
function teamFor(user, id) {
  const t = get('SELECT * FROM teams WHERE id = ?', idOf(id));
  if (!t || !(user.role === 'admin' || t.coach_id === user.id || isSpeaker(t.id, user.id))) throw missing();
  return t;
}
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

// A planned tournament belongs to its speaker. They, their coaches and admins change it; anyone in the team sees it.
const mayPlan = (user, owner) => user.role === 'admin' || user.id === owner || coachOf(user, owner);

// A coach's page of shared materials gets its secret link the first time something of theirs is shared
function libraryOf(coachId) {
  if (!get('SELECT library FROM users WHERE id = ?', coachId)?.library)
    run(
      'UPDATE users SET library = ? WHERE id = ? AND library IS NULL',
      crypto.randomBytes(18).toString('base64url'),
      coachId,
    );
  return get('SELECT library FROM users WHERE id = ?', coachId)?.library;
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

function userRow(id) {
  const u = get('SELECT * FROM users WHERE id = ?', idOf(id));
  if (!u) throw missing();
  return u;
}

module.exports = {
  userRow,
  libraryOf,
  coachOf,
  partnerOf,
  mayOn,
  mayPlan,
  isSpeaker,
  teamFor,
  manages,
  seesAll,
  managing,
  managed,
  row,
  managedRow,
  speechOf,
  targetTeams,
};
