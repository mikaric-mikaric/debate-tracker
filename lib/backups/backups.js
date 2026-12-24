'use strict';
// Copies the database into the backups folder once a day and once a month. It keeps the 7 newest daily copies and the 2 newest monthly ones.
// download.js makes the backup that admins download, to keep one away from this server.
const fs = require('node:fs');
const path = require('node:path');
const { BACKUP_DIR: DIR, backups } = require('../config');
const { get } = require('../db');
const { serverDay } = require('../util/days');
const log = require('../util/log');
const { make } = require('./jobs');

// Only files with such names are ever deleted
const KINDS = [
  { name: /^tracker-\d{4}-\d\d-\d\d\.db$/, keep: 7 },
  { name: /^tracker-\d{4}-\d\d\.db$/, keep: 2 },
];
const LEFT_OVER = /^(?:download-[\w-]+\.db|(?:download|tracker)-[\w-]+\.db\.new)$/; // see start()

// Makes today's and this month's copy if they are missing. Gives the names of the new files.
async function backup(today = serverDay()) {
  if (!get('SELECT 1 x FROM users')) return []; // an empty database must never push out good copies
  fs.mkdirSync(DIR, { recursive: true });
  const daily = `tracker-${today}.db`,
    monthly = `tracker-${today.slice(0, 7)}.db`,
    at = name => path.join(DIR, name),
    made = [];
  if (!fs.existsSync(at(daily))) {
    await make('db', at(daily));
    made.push(daily);
  }
  if (!fs.existsSync(at(monthly))) {
    // the first copy of a month also stays as the monthly one
    try {
      await fs.promises.copyFile(at(daily), at(monthly) + '.new');
      fs.renameSync(at(monthly) + '.new', at(monthly));
    } finally {
      fs.rmSync(at(monthly) + '.new', { force: true });
    }
    made.push(monthly);
  }
  // Only now that the new copies are good, the older ones go
  for (const kind of KINDS)
    for (const old of fs
      .readdirSync(DIR)
      .filter(f => kind.name.test(f))
      .sort()
      .slice(0, -kind.keep))
      fs.rmSync(at(old));
  return made;
}
let busy = false;
async function check() {
  if (busy) return;
  busy = true;
  try {
    for (const name of await backup()) console.log(`Backup saved: ${path.join(DIR, name)}`);
  } catch (e) {
    log('The backup failed:', e.message);
  } finally {
    busy = false;
  }
}

function start() {
  // Unfinished copies that were interrupted by a restart, and downloads from before version 1.34
  if (fs.existsSync(DIR))
    for (const f of fs.readdirSync(DIR)) if (LEFT_OVER.test(f)) fs.rmSync(path.join(DIR, f), { force: true });
  if (!backups) return;
  check();
  setInterval(check, 3600e3).unref();
}

module.exports = { backup, start };
