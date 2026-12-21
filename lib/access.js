'use strict';
// Who may see and change what
const { get } = require('../db');
const { bad, denied, missing, idOf } = require('./common');

// A speech belongs to its speaker. They, their current partners and coaches, and admins read it.
// The speaker and their coaches change its details; the speaker writes the self-study note, the coach the feedback.
const coachOf = (user, owner) =>
  !!get(
    'SELECT 1 x FROM teams t JOIN team_speakers s ON s.team_id = t.id WHERE t.coach_id = ? AND s.user_id = ?',
    user.id,
    owner,
  );
const partnerOf = (user, owner) =>
  !!get(
    'SELECT 1 x FROM team_speakers a JOIN team_speakers b ON b.team_id = a.team_id WHERE a.user_id = ? AND b.user_id = ?',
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
function managed(user, id) {
  const t = teamFor(user, id);
  if (!manages(user, t)) throw denied();
  return t;
}
function row(table, user, id) {
  // table is always a fixed name from this file
  const r = get(`SELECT * FROM ${table} WHERE id = ?`, idOf(id));
  if (!r) throw missing();
  return [r, teamFor(user, r.team_id)];
}
function targetTeams(user, list) {
  if (!Array.isArray(list) || !list.length || list.length > 200) throw bad('Choose at least one team.');
  return [...new Set(list.map(idOf))].map(id => managed(user, id));
}

// A planned tournament belongs to its speaker. They, their coaches and admins change it; anyone in the team sees it.
const mayPlan = (user, owner) => user.role === 'admin' || user.id === owner || coachOf(user, owner);

function userRow(id) {
  const u = get('SELECT * FROM users WHERE id = ?', idOf(id));
  if (!u) throw missing();
  return u;
}

module.exports = {
  userRow,
  coachOf,
  partnerOf,
  mayOn,
  mayPlan,
  isSpeaker,
  teamFor,
  manages,
  managed,
  row,
  targetTeams,
};
