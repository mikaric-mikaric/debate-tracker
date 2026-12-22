'use strict';
// What the app removes by itself every 15 minutes: things that have expired, and nothing else. No server: it calls the
// parts directly, and moves the clock instead of waiting.
const { settingsFor, tempDir, removeDir } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = tempDir('cleanup');
Object.assign(process.env, settingsFor(dir)); // before the files below, which read the settings when they load
test.after(() => removeDir(dir));
const { get, run, all } = require('../lib/db');
const copies = require('../lib/references/copies');
const files = require('../lib/references/files');
const links = require('../lib/accounts/links');
const sessions = require('../lib/accounts/sessions');
const tries = require('../lib/accounts/tries');

const MINUTE = 60e3,
  HOUR = 60 * MINUTE,
  DAY = 24 * HOUR;
const now = Date.parse('2026-05-10T12:00:00Z');
// A test with a clock of its own
const at = (name, body) =>
  test(name, async t => {
    t.mock.timers.enable({ apis: ['Date'], now });
    await body(ms => t.mock.timers.setTime(now + ms));
  });
const addUser = email =>
  run(`INSERT INTO users (username, name, role, password) VALUES (?, 'Name', 'coach', '')`, email).lastInsertRowid;

at('tries are counted for 15 minutes', later => {
  for (let i = 0; i < 3; i++) tries.limit('a', 3, 'Too many.');
  assert.throws(() => tries.limit('a', 3, 'Too many.'), { status: 429, message: 'Too many.' });
  tries.undo('a'); // one of them did not count after all
  tries.limit('a', 3, 'Too many.');
  tries.undo('never tried');
  later(14 * MINUTE);
  tries.cleanup();
  assert.equal(tries.count('a'), 3);
  later(16 * MINUTE);
  assert.equal(tries.count('a'), 0);
  tries.cleanup();
  tries.limit('a', 3, 'Too many.');
});

at('sessions and links in emails go when they expire', later => {
  const id = addUser('links@x.org'),
    left = () => ({
      sessions: all('SELECT expires FROM sessions').length,
      links: all('SELECT kind FROM email_links ORDER BY kind').map(l => l.kind),
    });
  run('INSERT INTO sessions (token_hash, user_id, expires) VALUES (?, ?, ?)', 'x', id, now + DAY);
  links.emailLink(get('SELECT * FROM users WHERE id = ?', id), 'reset', 1);
  links.emailLink(get('SELECT * FROM users WHERE id = ?', id), 'confirm', 72);
  const clean = () => [sessions, links].forEach(part => part.cleanup());
  clean();
  assert.deepEqual(left(), { sessions: 1, links: ['confirm', 'reset'] });
  later(2 * HOUR);
  clean();
  assert.deepEqual(left(), { sessions: 1, links: ['confirm'] });
  later(4 * DAY);
  clean();
  assert.deepEqual(left(), { sessions: 0, links: [] });
});

at('copies of reference files stay on the disk for 15 minutes after the last use', async later => {
  const user = addUser('files@x.org'),
    add = (name, data) =>
      Number(
        run(
          `INSERT INTO ref_files (user_id, name, type, size, data, uploaded) VALUES (?, ?, 'txt', ?, ?, ?)`,
          user,
          name,
          data.length,
          Buffer.from(data),
          now,
        ).lastInsertRowid,
      ),
    onDisk = () => fs.readdirSync(path.join(dir, 'copies')).length;
  const one = add('one.txt', 'first'),
    two = add('two.txt', 'second');
  const [a, b, c] = await Promise.all([copies.copyOf(one), copies.copyOf(one), copies.copyOf(two)]);
  assert.equal(a.path, b.path, 'two people who open the same file share one copy');
  assert.equal(fs.readFileSync(c.path, 'utf8'), 'second');
  assert.equal(onDisk(), 2);

  later(10 * MINUTE);
  await copies.copyOf(two); // used again
  later(20 * MINUTE);
  copies.cleanup();
  await new Promise(r => setTimeout(r, 50));
  assert.deepEqual([fs.existsSync(a.path), fs.existsSync(c.path)], [false, true]);

  // New contents give a new copy; the old one stays until the next clean-up, for someone who is just reading it
  files.changeText(two, 'txt', 'changed');
  const d = await copies.copyOf(two);
  assert.equal(fs.readFileSync(d.path, 'utf8'), 'changed');
  assert.notEqual(d.code, c.code);
  assert.equal(onDisk(), 2);
  copies.cleanup();
  await new Promise(r => setTimeout(r, 50));
  assert.deepEqual([fs.existsSync(c.path), fs.existsSync(d.path)], [false, true]);

  // A copy that something else deleted, such as a second app during a restart, is made again
  fs.rmSync(d.path);
  const [e, f] = await Promise.all([copies.copyOf(two), copies.copyOf(two)]);
  assert.equal(fs.readFileSync(e.path, 'utf8'), 'changed');
  assert.equal(e.path, f.path);

  await assert.rejects(copies.copyOf(987654), { status: 404 });
  // Files that nobody added to a team go after a day
  files.cleanup();
  assert.equal(all('SELECT id FROM ref_files').length, 2);
  later(2 * DAY);
  files.cleanup();
  assert.equal(all('SELECT id FROM ref_files').length, 0);
});

at('what an earlier run left behind goes, but not what is still being written', async () => {
  const put = (name, age) => {
    const file = path.join(dir, name),
      time = new Date(now - age);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'x');
    fs.utimesSync(file, time, time);
    return file;
  };
  const before = ['incoming/a', 'copies/9-a'].map(name => put(name, 16 * MINUTE)),
    recent = ['incoming/b', 'copies/9-b'].map(name => put(name, MINUTE));
  files.cleanup();
  assert.deepEqual([...before, ...recent].map(fs.existsSync), [false, false, true, true]);
});
