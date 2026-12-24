'use strict';
// Makes a complete, checked copy of the database. It also works while people use the site.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { DATA_DIR } = require('../../config');

function copyTo(file) {
  const fresh = file + '.new';
  try {
    fs.rmSync(fresh, { force: true });
    const db = new DatabaseSync(path.join(DATA_DIR, 'tracker.db'));
    db.exec('PRAGMA busy_timeout = 5000');
    db.prepare('VACUUM INTO ?').run(fresh);
    db.close();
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

module.exports = { copyTo };
