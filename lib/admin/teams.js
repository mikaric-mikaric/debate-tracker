'use strict';
// The control panel: every team and group. Admins choose any coach and any speakers.
const { teamFor } = require('../teams/access');
const { saveTeam, adminTeam, deleteTeam } = require('../teams/members');

const routes = [
  {
    method: 'POST',
    path: '/api/admin/teams',
    access: 'admin',
    handle: ({ data }) => saveTeam(0, adminTeam(data)),
  },
  {
    method: 'PATCH',
    path: '/api/admin/teams/:team',
    access: 'admin',
    handle: ({ user, params, data }) => saveTeam(teamFor(user, params.team).id, adminTeam(data)),
  },
  {
    method: 'DELETE',
    path: '/api/admin/teams/:team',
    access: 'admin',
    handle: ({ user, params }) => deleteTeam(teamFor(user, params.team).id),
  },
];

module.exports = { routes };
