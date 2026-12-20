'use strict';
// Copies the database into the backups folder once a month and keeps the two newest copies.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { log, get, run } = require('./db'); // also loads the .env file

const DIR = process.env.BACKUP_DIR || path.join(__dirname, 'backups'), KEEP = 2;
const NAME = /^tracker-\d{4}-\d\d\.db$/; // only files with such a name are ever deleted

function backup(now = new Date()) { // gives the file name, or nothing if there is nothing to do
  if (!get('SELECT 1 x FROM users')) return; // an empty database must never push out good copies
  const name = `tracker-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}.db`, file = path.join(DIR, name), fresh = file + '.new';
  fs.mkdirSync(DIR, { recursive: true });
  if (fs.existsSync(file)) return;
  try {
    fs.rmSync(fresh, { force: true });
    run('VACUUM INTO ?', fresh); // a complete copy, also while people use the site
    const copy = new DatabaseSync(fresh, { readOnly: true });
    try { if (copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('the copy is damaged'); } finally { copy.close(); }
    fs.renameSync(fresh, file);
  } finally { fs.rmSync(fresh, { force: true }); }
  // Only now that the new copy is good, the older ones go
  for (const old of fs.readdirSync(DIR).filter(f => NAME.test(f)).sort().slice(0, -KEEP)) fs.rmSync(path.join(DIR, old));
  return name;
}
function check() { try { const name = backup(); if (name) console.log(`Backup saved: ${path.join(DIR, name)}`); } catch (e) { log('The monthly backup failed:', e.message); } }

module.exports = { backup, start() { if (process.env.BACKUP === 'off') return; check(); setInterval(check, 6 * 3600e3).unref(); } };
