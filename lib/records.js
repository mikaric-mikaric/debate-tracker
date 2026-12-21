'use strict';
// Competition records from Debate Directory. directory.js does the lookup in its own process.
const path = require('node:path');
const { fork } = require('node:child_process');
const { get, run } = require('../db');
const { bad, denied, text, idOf } = require('./common');
const { userRow } = require('./access');

/* ---------- Debate Directory records ---------- */
const directoryOn = process.env.DIRECTORY !== 'off';
let looking = false,
  again = false,
  lookupFailed = false;
function lookUp() {
  // one lookup at a time; directory.js finds out by itself who is waiting for a record
  if (!directoryOn) return;
  if (looking) {
    again = true;
    return;
  }
  looking = true;
  const done = code => {
    if (!looking) return;
    looking = false;
    lookupFailed = code !== 0;
    if (lookupFailed) run('UPDATE directory_records SET refresh = 2 WHERE refresh = 1'); // the saved record stays
    if (again) {
      again = false;
      lookUp();
    }
  };
  fork(path.join(__dirname, '..', 'directory.js'))
    .on('exit', done)
    .on('error', () => done(1));
}
const forget = id => {
  run('DELETE FROM directory_records WHERE user_id = ?', id);
  lookUp();
};
function recordOf(id) {
  const r = get('SELECT json, refresh FROM directory_records WHERE user_id = ?', id);
  return r
    ? { ...JSON.parse(r.json), update: ['', 'running', 'failed'][r.refresh] }
    : { status: lookupFailed && !looking ? 'failed' : 'pending' };
}
function directoryChoice(b) {
  if (b.choice === 'auto') return null;
  if (b.choice === 'off') return 'off';
  const v = text(b.value, 'Name or link', 300),
    m = /debatedirectory\.com\/debaters\/(\d{1,9})(?:\/([a-z0-9-]*))?/i.exec(v);
  if (m) return `id:${Number(m[1])}:${(m[2] || '').toLowerCase()}`;
  if (/[/:]/.test(v)) throw bad('Enter a name, or a link such as debatedirectory.com/debaters/123/name.');
  return 'name:' + v;
}

const routes = [
  // Speakers choose their own Debate Directory profile; admins can do it for anyone
  {
    method: 'PUT',
    path: /^\/api\/users\/(\d+)\/directory$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const id = idOf(params[1]);
      if (id !== user.id && user.role !== 'admin') throw denied();
      run('UPDATE users SET directory = ? WHERE id = ?', directoryChoice(data), userRow(id).id);
      forget(id);
      return {};
    },
  },

  {
    method: 'POST',
    path: /^\/api\/users\/(\d+)\/directory$/,
    access: 'user',
    handle: ({ user, params }) => {
      const id = idOf(params[1]);
      if (id !== user.id && user.role !== 'admin') throw denied();
      run('UPDATE directory_records SET refresh = 1 WHERE user_id = ?', userRow(id).id);
      lookUp();
      return {};
    },
  },
];

module.exports = { directoryOn, lookUp, forget, recordOf, routes };
