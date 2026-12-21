'use strict';
// Copies the database into the backups folder once a day and once a month. It keeps the 7 newest daily copies and the 2 newest monthly ones.
// Admins can also download a fresh copy from the control panel, to keep one away from this server.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { log, get, run } = require('./db'); // also loads the .env file

const DIR = process.env.BACKUP_DIR || path.join(__dirname, 'backups');
// Only files with such names are ever deleted
const KINDS = [
  { name: /^tracker-\d{4}-\d\d-\d\d\.db$/, keep: 7 },
  { name: /^tracker-\d{4}-\d\d\.db$/, keep: 2 },
];
const pad = n => String(n).padStart(2, '0');

// A complete, checked copy of the database, also while people use the site. The file is only private to this user.
function copyTo(file) {
  const fresh = file + '.new';
  try {
    fs.rmSync(fresh, { force: true });
    run('VACUUM INTO ?', fresh);
    const copy = new DatabaseSync(fresh, { readOnly: true });
    try {
      if (copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('the copy is damaged');
    } finally {
      copy.close();
    }
    fs.renameSync(fresh, file);
  } finally {
    fs.rmSync(fresh, { force: true });
  }
}

function backup(now = new Date()) {
  // gives the names of the new files; none if there was nothing to do
  if (!get('SELECT 1 x FROM users')) return []; // an empty database must never push out good copies
  fs.mkdirSync(DIR, { recursive: true });
  const month = `tracker-${now.getFullYear()}-${pad(now.getMonth() + 1)}`,
    daily = `${month}-${pad(now.getDate())}.db`,
    monthly = `${month}.db`,
    made = [];
  const at = n => path.join(DIR, n);
  if (!fs.existsSync(at(daily))) {
    copyTo(at(daily));
    made.push(daily);
  }
  if (!fs.existsSync(at(monthly))) {
    // the first copy of a month also stays as the monthly one
    try {
      fs.copyFileSync(at(daily), at(monthly) + '.new');
      fs.renameSync(at(monthly) + '.new', at(monthly));
    } finally {
      fs.rmSync(at(monthly) + '.new', { force: true });
    }
    made.push(monthly);
  }
  // Only now that the new copies are good, the older ones go
  for (const k of KINDS)
    for (const old of fs
      .readdirSync(DIR)
      .filter(f => k.name.test(f))
      .sort()
      .slice(0, -k.keep))
      fs.rmSync(at(old));
  return made;
}
function check() {
  try {
    for (const name of backup()) console.log(`Backup saved: ${path.join(DIR, name)}`);
  } catch (e) {
    log('The backup failed:', e.message);
  }
}

// For the download: a fresh copy in a temporary file. The caller deletes it when it has been sent.
function fresh() {
  fs.mkdirSync(DIR, { recursive: true });
  const file = path.join(DIR, `download-${crypto.randomBytes(8).toString('hex')}.db`);
  copyTo(file);
  return file;
}
// Downloads that were interrupted by a restart
function tidy() {
  if (fs.existsSync(DIR))
    for (const f of fs.readdirSync(DIR))
      if (/^download-[0-9a-f]{16}\.db$/.test(f)) fs.rmSync(path.join(DIR, f), { force: true });
}

module.exports = {
  backup,
  fresh,
  start() {
    tidy();
    if (process.env.BACKUP === 'off') return;
    check();
    setInterval(check, 3600e3).unref();
  },
};
