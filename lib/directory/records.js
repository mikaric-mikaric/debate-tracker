'use strict';
// Competition records from Debate Directory. The lookup itself is in process/.
const { get, run } = require('../db');
const { directory } = require('../config');
const { bad } = require('../errors');
const { FIELD } = require('../checks');
const { userRow } = require('../accounts/users');
const { selfOrAdmin } = require('../teams/access');
const jobs = require('./jobs');

let failed = false; // the last lookup

// Looks up everyone who has no record yet or asked for an update. The other process finds out by itself who that is.
function lookUp() {
  if (!directory.on) return;
  jobs.start('records', ok => {
    failed = !ok;
    if (failed) run('UPDATE directory_records SET refresh = 2 WHERE refresh = 1'); // the saved record stays
  });
}
// After a new name or a new choice, the record is looked up again
function forget(id) {
  run('DELETE FROM directory_records WHERE user_id = ?', id);
  lookUp();
}
function recordOf(id) {
  const r = get('SELECT json, refresh FROM directory_records WHERE user_id = ?', id);
  return r
    ? { ...JSON.parse(r.json), update: ['', 'running', 'failed'][r.refresh] }
    : { status: failed && !jobs.busy('records') ? 'failed' : 'pending' };
}
// What the person chose: null for their account's name, 'off', 'name:...', or 'id:<number>:<name in the link>'
function directoryChoice(b) {
  if (b.choice === 'auto') return null;
  if (b.choice === 'off') return 'off';
  const v = FIELD.profile(b.value),
    m = /debatedirectory\.com\/debaters\/(\d{1,9})(?:\/([a-z0-9-]*))?/i.exec(v);
  if (m) return `id:${Number(m[1])}:${(m[2] || '').toLowerCase()}`;
  if (/[/:]/.test(v)) throw bad('Enter a name, or a link such as debatedirectory.com/debaters/123/name.');
  return 'name:' + v;
}

const routes = [
  // Speakers choose their own Debate Directory profile; admins can do it for anyone
  {
    method: 'PUT',
    path: '/api/users/:user/directory',
    access: 'user',
    handle: ({ user, params, data }) => {
      const { id } = userRow(selfOrAdmin(user, params.user));
      run('UPDATE users SET directory = ? WHERE id = ?', directoryChoice(data), id);
      forget(id);
      return {};
    },
  },
  {
    method: 'POST',
    path: '/api/users/:user/directory',
    access: 'user',
    handle: ({ user, params }) => {
      const { id } = userRow(selfOrAdmin(user, params.user));
      run('UPDATE directory_records SET refresh = 1 WHERE user_id = ?', id);
      lookUp();
      return {};
    },
  },
];

module.exports = { lookUp, forget, recordOf, routes };
