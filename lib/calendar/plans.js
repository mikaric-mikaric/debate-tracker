'use strict';
// Planned tournaments. Each belongs to one speaker.
const { get, run, tx } = require('../db');
const { bad, denied, missing } = require('../errors');
const { anyDate, idOf, FIELD } = require('../checks');
const { mayPlan, teamFor, pupilFor, pupilsOf, inSameTeam } = require('../teams/access');
const { daysBetween } = require('../util/days');

const MAX_PLAN_DAYS = 31,
  MAX_PLANS = 1000; // of one speaker

function planValues(b) {
  const name = FIELD.tournament(b.name),
    start = anyDate(b.start),
    end = b.end ? anyDate(b.end) : '';
  if (end && end < start) throw bad('The last day cannot be before the first day.');
  if (end && daysBetween(start, end) > MAX_PLAN_DAYS) throw bad('A tournament can last 31 days at most.');
  return { name, start, end: end === start ? '' : end };
}
function addPlan(who, v) {
  if (get('SELECT count(*) n FROM plans WHERE user_id = ?', who).n >= MAX_PLANS)
    throw bad('There are too many planned tournaments. Delete some old ones first.');
  run('INSERT INTO plans (user_id, name, start, end) VALUES (?, ?, ?, ?)', who, v.name, v.start, v.end);
}
function planRow(user, id) {
  const p = get('SELECT * FROM plans WHERE id = ?', idOf(id));
  if (!p) throw missing();
  if (!mayPlan(user, p.user_id)) throw inSameTeam(user, p.user_id) ? denied() : missing();
  return p;
}

const routes = [
  // A speaker plans for themselves, a coach or admin for any speaker. Ticking "partner" adds the same tournament for the
  // team's other speakers too (not in a group, where students plan for themselves).
  {
    method: 'POST',
    path: '/api/teams/:team/plans',
    access: 'user',
    handle: ({ user, params, data }) => {
      const t = teamFor(user, params.team),
        who = pupilFor(user, t, data.user || user.id);
      const v = planValues(data),
        others = data.partner && t.kind !== 'group' ? pupilsOf(t.id).filter(p => p !== who) : [];
      tx(() => {
        addPlan(who, v);
        for (const o of others) addPlan(o, v);
      });
      return {};
    },
  },
  {
    method: 'PATCH',
    path: '/api/plans/:plan',
    access: 'user',
    handle: ({ user, params, data }) => {
      const p = planRow(user, params.plan),
        v = planValues(data);
      run('UPDATE plans SET name = ?, start = ?, end = ? WHERE id = ?', v.name, v.start, v.end, p.id);
      return {};
    },
  },
  {
    method: 'DELETE',
    path: '/api/plans/:plan',
    access: 'user',
    handle: ({ user, params }) => {
      run('DELETE FROM plans WHERE id = ?', planRow(user, params.plan).id);
      return {};
    },
  },
];

module.exports = { routes };
