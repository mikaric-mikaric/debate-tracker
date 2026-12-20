'use strict';
// Monthly backups, in a temporary folder.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-b-')), DIR = path.join(dir, 'backups');
Object.assign(process.env, { DATA_DIR: path.join(dir, 'data'), BACKUP_DIR: DIR });
const { run } = require('./db'), { backup } = require('./backup');
const list = () => fs.readdirSync(DIR).sort(), names = f => { const d = new DatabaseSync(path.join(DIR, f), { readOnly: true }); const n = d.prepare('SELECT name FROM users ORDER BY id').all().map(u => u.name); d.close(); return n; };
const add = name => run("INSERT INTO users (username, name, role, password) VALUES (?, ?, 'admin', 'x')", name + '@x.org', name);
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('one backup a month, the two newest are kept', () => {
  assert.equal(backup(new Date(2026, 10, 5)), undefined, 'nothing while there are no accounts');
  add('A'); assert.equal(backup(new Date(2026, 10, 5)), 'tracker-2026-11.db');
  fs.writeFileSync(path.join(DIR, 'my notes.txt'), 'x');
  add('B'); assert.equal(backup(new Date(2026, 10, 30)), undefined, 'once a month'); assert.deepEqual(names('tracker-2026-11.db'), ['A']);
  assert.equal(backup(new Date(2026, 11, 1)), 'tracker-2026-12.db'); assert.deepEqual(names('tracker-2026-12.db'), ['A', 'B']);
  add('C'); assert.equal(backup(new Date(2027, 0, 1)), 'tracker-2027-01.db');
  assert.deepEqual(list(), ['my notes.txt', 'tracker-2026-12.db', 'tracker-2027-01.db'], 'the oldest is gone, other files stay');
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(DIR, 'tracker-2027-01.db')).mode & 0o77, 0, 'private');
  // If a backup fails, the older ones stay
  fs.mkdirSync(path.join(DIR, 'tracker-2027-02.db.new')); fs.writeFileSync(path.join(DIR, 'tracker-2027-02.db.new', 'x'), '');
  assert.throws(() => backup(new Date(2027, 1, 1))); assert.equal(list().filter(f => /\.db$/.test(f)).length, 2);
});
test('the app makes the backup, and can start from one', async () => {
  fs.rmSync(DIR, { recursive: true, force: true }); const env = { ...process.env, PORT: 8900 + process.pid % 1000, HOST: '127.0.0.1', DIRECTORY: 'off', TRANSCRIBE: 'off' };
  const once = async more => { const s = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: { ...env, ...more }, stdio: ['ignore', 'pipe', 'ignore'] }); let said = ''; s.stdout.on('data', d => said += d);
    for (let i = 0; i < 100 && !/No admin|Backup saved|is running[^]*/.test(said); i++) await new Promise(r => setTimeout(r, 50)); await new Promise(r => setTimeout(r, 300)); await new Promise(r => { s.once('exit', r); s.kill(); }); };
  await once({ BACKUP: 'off' }); assert.equal(fs.existsSync(DIR), false);
  await once({}); assert.equal(list().length, 1); assert.match(list()[0], /^tracker-\d{4}-\d\d\.db$/);
  const other = path.join(dir, 'restored'); fs.mkdirSync(other); fs.copyFileSync(path.join(DIR, list()[0]), path.join(other, 'tracker.db'));
  await once({ DATA_DIR: other, BACKUP: 'off' }); const d = new DatabaseSync(path.join(other, 'tracker.db')); assert.equal(d.prepare('SELECT count(*) n FROM users').get().n, 3); d.close();
});
