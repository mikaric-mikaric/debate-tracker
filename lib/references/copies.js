'use strict';
// Reference files are kept in the database, so a backup holds everything. To send one, it is first copied to a file in
// data/copies/, and sent from there a piece at a time. When a whole group opens the same 20 MB file at once, that takes
// one copy on the disk instead of thirty in memory.
const fs = require('node:fs');
const path = require('node:path');
const { DATA_DIR } = require('../config');
const { get } = require('../db');
const { missing } = require('../errors');
const { dropLeftOvers } = require('../util/left-overs');
const { limiter } = require('../util/limiter');
const { secret, sha } = require('../util/secrets');

const DIR = path.join(DATA_DIR, 'copies'),
  KEEP = 15 * 60e3; // after the last use
const copies = new Map(), // file id → { path; ready: { path, size, code }, once it is written; used: when }
  old = []; // copies of contents that have changed since
const turn = limiter(1); // so only one file at a time is in memory

async function write(id, file) {
  const row = get('SELECT data FROM ref_files WHERE id = ?', id);
  if (!row) throw missing();
  await fs.promises.mkdir(DIR, { recursive: true });
  await fs.promises.writeFile(file, row.data);
  return { path: file, size: row.data.length, code: sha(row.data).slice(0, 32) };
}
function begin(id) {
  const file = path.join(DIR, `${id}-${secret(6)}`),
    copy = { path: file, ready: turn(() => write(id, file)) };
  copies.set(id, copy);
  copy.ready.catch(() => forget(id, copy)); // the next request tries again
  return copy;
}
const forget = (id, copy) => copies.get(id) === copy && copies.delete(id);
async function copyOf(id) {
  const copy = copies.get(id) || begin(id);
  copy.used = Date.now();
  const ready = await copy.ready;
  if (fs.existsSync(copy.path)) return ready;
  // Something else deleted it, such as a second app that ran for a moment during a restart. So it is made again.
  forget(id, copy);
  const again = copies.get(id) || begin(id);
  again.used = Date.now();
  return again.ready;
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
  dropLeftOvers(DIR, new Set([...copies.values()].map(copy => copy.path))); // from before a restart
}

module.exports = { copyOf, outdated, cleanup };
