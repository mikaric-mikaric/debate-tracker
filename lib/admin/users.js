'use strict';
// The control panel: everyone's accounts
const { get, all, run, tx } = require('../db');
const { bad } = require('../errors');
const { email, role, FIELD } = require('../checks');
const { hashPassword, tempPassword } = require('../accounts/passwords');
const { deleteAccount } = require('../accounts/remove');
const { userRow, publicUser, freeEmail, addUser, resetPassword, isLastAdmin } = require('../accounts/users');
const { dropLinks } = require('../accounts/links');
const records = require('../directory/records');
const { allTeams } = require('../teams/members');
const { defaults } = require('./default-skills');
const { forNewTeams, sectionOrder } = require('./sections');
const { tabOrder } = require('./tabs');

const teamsOf = id =>
  all(
    'SELECT name FROM teams WHERE coach_id = ? OR id IN (SELECT team_id FROM team_speakers WHERE user_id = ?) ORDER BY name',
    id,
    id,
  ).map(t => t.name);
// Everyone, each with the names of their teams. teams: what allTeams() gives.
function allUsers(teams) {
  const names = new Map(); // person → their teams
  for (const t of teams)
    for (const p of [t.coach, ...t.speakers]) names.set(p.id, [...(names.get(p.id) || []), t.name]);
  return all('SELECT * FROM users ORDER BY name').map(u => ({ ...publicUser(u), teams: names.get(u.id) || [] }));
}

const routes = [
  // Everything the control panel shows
  {
    method: 'GET',
    path: '/api/admin',
    access: 'admin',
    handle: () => {
      const teams = allTeams();
      return {
        users: allUsers(teams),
        teams,
        skills: defaults(),
        tabs: tabOrder(),
        sections: sectionOrder(forNewTeams()),
      };
    },
  },
  {
    method: 'POST',
    path: '/api/admin/users',
    access: 'admin',
    handle: async ({ data }) => {
      const u = { email: email(data.email), name: FIELD.name(data.name), role: role(data.role) },
        pw = tempPassword(),
        hash = await hashPassword(pw);
      freeEmail(u.email, 0);
      addUser({ ...u, password: hash, mustChange: true });
      records.lookUp();
      return { password: pw };
    },
  },
  {
    method: 'PATCH',
    path: '/api/admin/users/:user',
    access: 'admin',
    handle: ({ params, data }) => {
      const u = userRow(params.user),
        r = role(data.role),
        n = freeEmail(data.email === u.username ? u.username : email(data.email), u.id),
        name = FIELD.name(data.name);
      if (r !== u.role) {
        if (isLastAdmin(u)) throw bad('This is the only admin. Make someone else an admin first.');
        const coaches = get('SELECT 1 x FROM teams WHERE coach_id = ?', u.id),
          speaks = get('SELECT 1 x FROM team_speakers WHERE user_id = ?', u.id);
        if ((coaches && r === 'speaker') || (speaks && r !== 'speaker'))
          throw bad(`Replace this person in their teams first: ${teamsOf(u.id).join(', ')}.`);
      }
      tx(() => {
        run('UPDATE users SET username = ?, name = ?, role = ? WHERE id = ?', n, name, r, u.id);
        if (n !== u.username) {
          run('UPDATE users SET verified = 0 WHERE id = ?', u.id);
          dropLinks(u.id);
        }
      });
      if (name !== u.name || r !== u.role) records.forget(u.id);
      return {};
    },
  },
  {
    method: 'DELETE',
    path: '/api/admin/users/:user',
    access: 'admin',
    handle: ({ user, params }) => {
      const u = userRow(params.user),
        t = teamsOf(u.id);
      if (u.id === user.id) throw bad('You cannot delete your own account.');
      if (t.length) throw bad(`Replace this person in their teams first: ${t.join(', ')}.`);
      deleteAccount(u.id);
      return {};
    },
  },
  {
    method: 'POST',
    path: '/api/admin/users/:user/reset',
    access: 'admin',
    handle: async ({ params }) => ({ password: await resetPassword(userRow(params.user).id) }),
  },
];

module.exports = { routes };
