'use strict';
// Reference files are kept in the database, so a backup holds everything. To send one, it is first copied to a file in
// data/copies/, and sent from there a piece at a time. When a whole group opens the same 20 MB file at once, that takes
// one copy on the disk instead of thirty in memory.
const fs = require('node:fs');
const path = require('node:path');
const { DATA_DIR } = require('../config');
const { get } = require('../db');
const { missing } = require('../errors');
const { limiter } = require('../util/limiter');
const { secret, sha } = require('../util/secrets');

const DIR = path.join(DATA_DIR, 'copies'),
  KEEP = 15 * 60e3; // after the last use
const copies = new Map(), // file id → { ready: { path, size, code }, once it is written; used: when }
  old = []; // copies of contents that have changed since
const turn = limiter(1); // so only one file at a time is in memory

async function write(id) {
  const row = get('SELECT data FROM ref_files WHERE id = ?', id);
  if (!row) throw missing();
  await fs.promises.mkdir(DIR, { recursive: true });
  const file = path.join(DIR, `${id}-${secret(6)}`);
  await fs.promises.writeFile(file, row.data);
  return { path: file, size: row.data.length, code: sha(row.data).slice(0, 32) };
}
function copyOf(id) {
  let copy = copies.get(id);
  if (!copy) {
    copy = { ready: turn(() => write(id)) };
    copies.set(id, copy);
    copy.ready.catch(() => copies.get(id) === copy && copies.delete(id)); // the next request tries again
  }
  copy.used = Date.now();
  return copy.ready;
}
// The contents changed. The old copy stays for a moment, because someone may just be starting to read it.
function outdated(id) {
  if (copies.has(id)) old.push(copies.get(id));
  copies.delete(id);
}
const remove = copy => copy.ready.then(({ path }) => fs.promises.rm(path, { force: true })).catch(() => {}); // it may still be open on Windows
function cleanup() {
  old.splice(0).forEach(remove);
  for (const [id, copy] of copies)
    if (copy.used < Date.now() - KEEP) {
      copies.delete(id);
      remove(copy);
    }
}
// Copies from before a restart
const start = () => fs.rmSync(DIR, { recursive: true, force: true });

module.exports = { copyOf, outdated, cleanup, start };
