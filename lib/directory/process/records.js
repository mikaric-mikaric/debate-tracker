'use strict';
// Looks up the speakers who have no saved record yet, or who asked for an update. No names are sent out: the public data
// files are downloaded and searched here.
const { all, run, tx } = require('../../db');
const { readMeta, readBoth, update } = require('./files');
const { finder } = require('./finder');

const CHECK_GAP = 10 * 60e3; // the site is asked for new files at most this often

const waiting = () =>
  all(
    `SELECT u.id, u.name, u.directory, r.user_id saved FROM users u LEFT JOIN directory_records r ON r.user_id = u.id
    WHERE u.role = 'speaker' AND (r.user_id IS NULL OR r.refresh = 1)`,
  );
async function lookUp() {
  if (!waiting().length) return;
  const meta = readMeta();
  let failed = null,
    files = null;
  if (!(Date.now() - meta.checked < CHECK_GAP)) {
    try {
      files = await update(meta);
    } catch (e) {
      failed = e;
      if (!meta.version) throw e;
    }
  }
  // If the update did not work, the older copy still helps new speakers, but it is not an update for the others
  const people = waiting().filter(u => !failed || !u.saved);
  if (people.length) {
    const find = finder(...(files ?? readBoth())),
      rows = people.map(u => [
        u,
        JSON.stringify({ ...find(u.name, u.directory), fetched: new Date(meta.checked).toISOString() }),
      ]);
    // Only save if the person has not changed their name or choice meanwhile
    tx(() =>
      rows.forEach(([u, j]) =>
        run(
          'INSERT OR REPLACE INTO directory_records (user_id, version, json) SELECT id, ?, ? FROM users WHERE id = ? AND name = ? AND directory IS ?',
          meta.version,
          j,
          u.id,
          u.name,
          u.directory,
        ),
      ),
    );
  }
  if (failed) throw failed;
}

module.exports = { lookUp };
