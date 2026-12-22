'use strict';
// The database: one SQLite file. get, all and run take a query and its values; tx puts several changes together, so
// either all of them happen or none.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const { DATA_DIR } = require('../config');
const { upgrade } = require('./upgrades');

fs.mkdirSync(DATA_DIR, { recursive: true });
const FILE = path.join(DATA_DIR, 'tracker.db');
const db = new DatabaseSync(FILE);
// WAL: people can read while someone writes, also from another process, such as a backup.
// synchronous = NORMAL: a write does not wait for the disk each time, which can take long on shared hosting and would stop
// everyone. If the power fails, the last moments can be lost, but the file is never damaged.
// cache_size: 16 MB of the file is kept in memory.
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
PRAGMA synchronous = NORMAL;
PRAGMA cache_size = -16000;
`);
upgrade(db);

// Each query is prepared once and used again. Queries are always fixed texts with ? for values, never built from input.
// Write ? once for each value: Node 22.13 cannot use one numbered value (?1) twice.
const cache = new Map();
const prepared = sql => {
  if (!cache.has(sql)) cache.set(sql, db.prepare(sql));
  return cache.get(sql);
};
const get = (sql, ...values) => prepared(sql).get(...values);
const all = (sql, ...values) => prepared(sql).all(...values);
const run = (sql, ...values) => prepared(sql).run(...values);
// Everything here is synchronous, so a tx cannot be mixed up with another request's. work must not be async.
function tx(work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
// For "WHERE id IN (...)" with a list: IN (SELECT value FROM json_each(?)) and idList(ids) as the value
const idList = ids => JSON.stringify(ids);
// The number of the row that run() added
const added = result => Number(result.lastInsertRowid);

module.exports = { FILE, get, all, run, tx, idList, added };
