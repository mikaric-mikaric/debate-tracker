'use strict';
// Daily and monthly backups, and the download, in a temporary folder.
const { startSite, settingsFor, tempDir, removeDir } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const dir = tempDir('backup'),
  DIR = path.join(dir, 'backups');
Object.assign(process.env, settingsFor(dir));
const { run } = require('../lib/db'),
  { backup } = require('../lib/backups/backups');
const list = () => fs.readdirSync(DIR).sort(),
  names = f => {
    const d = new DatabaseSync(path.join(DIR, f), { readOnly: true });
    const n = d
      .prepare('SELECT name FROM users ORDER BY id')
      .all()
      .map(u => u.name);
    d.close();
    return n;
  };
const add = name =>
  run("INSERT INTO users (username, name, role, password) VALUES (?, ?, 'admin', 'x')", name + '@x.org', name);
test.after(() => removeDir(dir));

test('a backup every day and every month; the 7 newest daily and 2 newest monthly copies are kept', async () => {
  const day = (m, d) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  assert.deepEqual(await backup(day(11, 5)), [], 'nothing while there are no accounts');
  add('A');
  assert.deepEqual(await backup(day(11, 5)), ['tracker-2026-11-05.db', 'tracker-2026-11.db']);
  fs.writeFileSync(path.join(DIR, 'my notes.txt'), 'x');
  add('B');
  assert.deepEqual(await backup(day(11, 5)), [], 'once a day');
  assert.deepEqual(names('tracker-2026-11-05.db'), ['A']);
  assert.deepEqual(await backup(day(11, 6)), ['tracker-2026-11-06.db'], 'the monthly copy is not made again');
  assert.deepEqual(names('tracker-2026-11-06.db'), ['A', 'B']);
  assert.deepEqual(names('tracker-2026-11.db'), ['A']);
  for (let d = 7; d <= 30; d++) await backup(day(11, d));
  add('C');
  assert.deepEqual(await backup(day(12, 1)), ['tracker-2026-12-01.db', 'tracker-2026-12.db']);
  assert.deepEqual(names('tracker-2026-12.db'), ['A', 'B', 'C']);
  await backup('2027-01-01');
  assert.deepEqual(
    list(),
    [
      'my notes.txt',
      'tracker-2026-11-26.db',
      'tracker-2026-11-27.db',
      'tracker-2026-11-28.db',
      'tracker-2026-11-29.db',
      'tracker-2026-11-30.db',
      'tracker-2026-12-01.db',
      'tracker-2026-12.db',
      'tracker-2027-01-01.db',
      'tracker-2027-01.db',
    ],
    'the oldest of each kind are gone, other files stay',
  );
  if (process.platform !== 'win32')
    for (const f of ['tracker-2027-01-01.db', 'tracker-2027-01.db'])
      assert.equal(fs.statSync(path.join(DIR, f)).mode & 0o77, 0, 'private');
  // If a backup fails, the older ones stay
  fs.mkdirSync(path.join(DIR, 'tracker-2027-01-02.db.new'));
  fs.writeFileSync(path.join(DIR, 'tracker-2027-01-02.db.new', 'x'), '');
  await assert.rejects(backup('2027-01-02'));
  assert.equal(list().filter(f => /\.db$/.test(f)).length, 9);
});
test('the app makes the backup, and can start from one', async t => {
  fs.rmSync(DIR, { recursive: true, force: true });
  let site = await startSite(t, {}, dir); // backups are off in tests
  await site.stop();
  assert.equal(fs.existsSync(DIR), false);
  // What a stop in the middle of a copy leaves behind goes at the next start; files with other names stay
  fs.mkdirSync(DIR);
  for (const f of ['download-a_b-1.db', 'download-c.db.new', 'tracker-2020-01-01.db.new', 'mine.db.new'])
    fs.writeFileSync(path.join(DIR, f), 'x');
  site = await startSite(t, { BACKUP: 'on' }, dir);
  await site.heard(/Backup saved: .*tracker-\d{4}-\d\d\.db/);
  await site.stop();
  assert.equal(list()[0], 'mine.db.new');
  fs.rmSync(path.join(DIR, 'mine.db.new'));
  assert.equal(list().length, 2);
  assert.match(list()[0], /^tracker-\d{4}-\d\d-\d\d\.db$/);
  assert.match(list()[1], /^tracker-\d{4}-\d\d\.db$/);

  const other = path.join(dir, 'restored');
  fs.mkdirSync(other);
  fs.copyFileSync(path.join(DIR, list()[0]), path.join(other, 'tracker.db'));
  site = await startSite(t, {}, other);
  assert.equal(site.db().prepare('SELECT count(*) n FROM users').get().n, 3);
});
