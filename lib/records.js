'use strict';
// Competition records from Debate Directory. directory.js does the lookup in its own process.
const fs = require('node:fs');
const path = require('node:path');
const { fork } = require('node:child_process');
const { DATA_DIR, get, run, log } = require('../db');
const { bad, denied, idOf, FIELD } = require('./common');
const { userRow } = require('./access');

/* ---------- Debate Directory records ---------- */
const directoryOn = process.env.DIRECTORY !== 'off';
let looking = false,
  again = false,
  lookupFailed = false,
  motionsWanted = false;
// One directory.js process at a time, as both kinds of work download the same files: records first, then motions
function lookUp() {
  // directory.js finds out by itself who is waiting for a record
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
    next();
  };
  fork(path.join(__dirname, '..', 'directory.js'))
    .on('exit', done)
    .on('error', () => done(1));
}
function next() {
  if (again) {
    again = false;
    lookUp();
  } else if (motionsWanted) {
    motionsWanted = false;
    makeMotions();
  }
}

/* ---------- motions from Debate Directory ---------- */
// directory.js writes them to a file about once a week, and only when someone looks at them: nothing runs in the background.
const MOTIONS = path.join(DATA_DIR, 'directory', 'motions.json'),
  WEEK = 7 * 864e5,
  RETRY = 3600e3; // after a failed download, the next try waits an hour
let motions = null, // { built, made, tags, list, mtime } read from the file
  motionsFailed = 0;
function makeMotions() {
  if (looking) {
    motionsWanted = true;
    return;
  }
  looking = true;
  const done = code => {
    if (!looking) return;
    looking = false;
    if (code !== 0) motionsFailed = Date.now();
    next();
  };
  fork(path.join(__dirname, '..', 'directory.js'), ['motions'])
    .on('exit', done)
    .on('error', () => done(1));
}
// The motions as they are now: { status: 'ready' | 'pending' | 'failed' | 'off', data }. An old list is used while a new one is made.
function ddMotions() {
  if (!directoryOn) return { status: 'off' };
  let mtime = 0;
  try {
    mtime = fs.statSync(MOTIONS).mtimeMs;
  } catch {}
  if (mtime && motions?.mtime !== mtime)
    try {
      motions = { ...JSON.parse(fs.readFileSync(MOTIONS, 'utf8')), mtime };
    } catch (e) {
      log('Debate Directory motions could not be read:', e.message);
      motions = null;
    }
  const old = !motions || Date.now() - motions.made > WEEK;
  if (old && !looking && Date.now() - motionsFailed > RETRY) makeMotions();
  if (motions) return { status: 'ready', data: motions };
  return { status: motionsFailed && !looking && !motionsWanted ? 'failed' : 'pending' };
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

module.exports = { directoryOn, lookUp, forget, recordOf, ddMotions, routes };
