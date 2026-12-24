'use strict';
// Daily and monthly backups, and the backup that admins download: a new server is set up from it.
const { ROOT, startSite, settingsFor, tempDir, removeDir, until, ok, no } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { parseEnv } = require('node:util');
const zlib = require('node:zlib');

const dir = tempDir('backup'),
  DIR = path.join(dir, 'backups');
Object.assign(process.env, settingsFor(dir));
const { run } = require('../lib/db'),
  { backup } = require('../lib/backups/backups'),
  download = require('../lib/backups/download'),
  { make } = require('../lib/backups/jobs'),
  { line } = require('../lib/backups/process/everything'),
  { settingsToKeep } = require('../lib/config');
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

/* ---------- the download ---------- */

// { name: contents } of a zip, read from the list at its end, as unzip programs do
function unzip(zip) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])),
    files = {};
  let at = zip.readUInt32LE(end + 16);
  for (let n = zip.readUInt16LE(end + 10); n; n--) {
    const [crc, packed, size, letters] = [16, 20, 24]
        .map(i => zip.readUInt32LE(at + i))
        .concat(zip.readUInt16LE(at + 28)),
      start = zip.readUInt32LE(at + 42),
      name = zip.toString('utf8', at + 46, at + 46 + letters);
    assert.deepEqual(zip.subarray(start + 6, start + 28), zip.subarray(at + 8, at + 30), 'the same before the file');
    assert.equal(zip.readUInt32LE(at + 38) >>> 16, 0o100600, 'private after unzipping');
    const from = start + 30 + letters,
      data = zlib.inflateRawSync(zip.subarray(from, from + packed));
    assert.deepEqual([data.length, zlib.crc32(data)], [size, crc], name);
    files[name] = data;
    at += 46 + letters;
  }
  assert.equal(at, end);
  return files;
}
async function backupOf(admin) {
  await ok(admin('POST', '/admin/backup'));
  return until(async () => {
    const answer = await ok(admin('GET', '/admin/backup'));
    return answer.state !== 'making' && answer;
  }, 'The backup');
}

test('the code and a downloaded backup are enough for a new server', async t => {
  const HARD = `it's "50%" of $HOME #1`,
    old = await startSite(t, {
      BASE_URL: 'https://debate.example.com',
      SITE_OWNER: 'Ana & Co',
      GOOGLE_CLIENT_ID: 'id',
      GOOGLE_CLIENT_SECRET: HARD,
    }),
    admin = await old.admin();
  const recording = Buffer.alloc(300000, 'recording'),
    speech = status =>
      old
        .db()
        .prepare("INSERT INTO speeches (user_id, uploaded, status) VALUES (?, '2026-12-01', ?)")
        .run(admin.id, status).lastInsertRowid;
  const [waits, text] = [speech('queued'), speech('done')];
  fs.mkdirSync(path.join(old.dir, 'uploads'), { recursive: true });
  for (const id of [waits, text]) fs.writeFileSync(path.join(old.dir, 'uploads', String(id)), recording);

  const first = await ok(admin('POST', '/admin/backup'));
  assert.equal(first.state, 'making');
  assert.ok(first.progress >= 0 && first.progress <= 100);
  const made = await backupOf(admin); // a second press waits for the same backup
  assert.equal(made.state, 'ready');
  assert.equal(old.said.match(/A backup to download is ready/g).length, 1);
  const got = await ok(admin('GET', '/admin/backup/file'));
  assert.equal(got.file.length, made.size);
  assert.match(
    got.headers.get('content-disposition'),
    /^attachment; filename="debate-tracker-backup-\d{4}-\d\d-\d\d-\d{4}\.zip"/,
  );
  const part = await admin.raw('/admin/backup/file', { range: 'bytes=10-19' }); // a download that broke off goes on
  assert.equal(part.status, 206);
  assert.deepEqual(Buffer.from(await part.arrayBuffer()), got.file.subarray(10, 20));
  assert.equal(fs.readdirSync(path.join(old.dir, 'backups', 'download')).length, 1, 'only the zip is kept');
  await old.stop();

  const files = unzip(got.file);
  assert.deepEqual(Object.keys(files), ['RESTORE.txt', '.env', 'data/tracker.db', `data/uploads/${waits}`]);
  assert.match(
    String(files['RESTORE.txt']),
    new RegExp(`^Debate tracker ${require('../package.json').version}, backup of 2`),
  );
  assert.doesNotMatch(String(files['RESTORE.txt']), /\{\{/);
  assert.deepEqual(files[`data/uploads/${waits}`], recording);

  // The new server: a copy of the code, the files from the zip, and no other settings than a free port
  const app = tempDir('new-server');
  t.after(() => removeDir(app));
  for (const f of ['lib', 'public', 'server.js', 'package.json'])
    fs.cpSync(path.join(ROOT, f), path.join(app, f), { recursive: true });
  for (const [name, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(app, name)), { recursive: true });
    fs.writeFileSync(path.join(app, name), data);
  }
  const none = Object.fromEntries(Object.keys(settingsFor('')).map(name => [name, process.env[name]]));
  for (const name of Object.keys(settingsFor('')))
    if (/^(DATA|BACKUP|BASE|TRUST|SITE|CONTACT|SMTP|MAIL|GOOGLE|ADMIN|TRANSCRIBE|DIRECTORY)/.test(name))
      none[name] = undefined;
  const fresh = await startSite(t, { ...none, PORT: '0' }, app, app),
    boss = fresh.client();
  assert.equal((await ok(boss('GET', '/config'))).google, true, 'the settings are there');
  await ok(boss('POST', '/login', { email: 'boss@x.org', password: admin.password }));
  assert.equal((await ok(boss('GET', '/me'))).user.name, 'Boss');
  const { stdout } = require('node:child_process').spawnSync(
    process.execPath,
    ['-e', "const c = require('./lib/config'); console.log(JSON.stringify([c.google.secret, c.owner, c.BASE_URL]))"],
    { cwd: app, env: { PATH: process.env.PATH }, encoding: 'utf8' },
  );
  assert.deepEqual(JSON.parse(stdout), [HARD, 'Ana & Co', 'https://debate.example.com']);
});

test('a backup that cannot be made says why, and an old one is deleted', async t => {
  const site = await startSite(t),
    admin = await site.admin();
  fs.writeFileSync(path.join(site.dir, 'backups'), 'a file where the folder should be');
  const failed = await backupOf(admin);
  assert.equal(failed.state, 'failed');
  assert.match(failed.error, /^The backup could not be made\. E(NOTDIR|EXIST)/);
  await no(admin('GET', '/admin/backup/file'), 404);
  fs.rmSync(path.join(site.dir, 'backups'));
  assert.equal((await backupOf(admin)).state, 'ready', 'the next try works');

  // In the process that makes it
  await assert.rejects(make('zip', path.join(dir, 'no such folder', 'x.zip')), /unable to open/);

  download.start();
  const { file } = await until(() => download.ready());
  download.cleanup();
  assert.ok(fs.existsSync(file), 'it stays for a while after its last use');
  download.ready().used = Date.now() - 16 * 60e3;
  download.cleanup();
  assert.deepEqual([fs.existsSync(file), download.look().state, download.ready()], [false, 'none', undefined]);
});

test('a backup is also ready when the web server has its own code in the process that makes it', async t => {
  // LiteSpeed loads code with such a listener into every Node process that the app starts. Node waits for as long as it is there.
  const site = await startSite(t, {
      BACKUP: 'on',
      NODE_OPTIONS: `--import=data:text/javascript,process.on('disconnect',()=>{})`,
    }),
    admin = await site.admin();
  const { state, size } = await backupOf(admin);
  assert.equal(state, 'ready');
  assert.equal((await ok(admin('GET', '/admin/backup/file'))).file.length, size);
  await site.stop();
  await site.start(); // now that there is an account, this makes the daily and the monthly copy
  await site.heard(/Backup saved: .*tracker-\d{4}-\d\d\.db/);
});

test('the settings in a backup are read in the same way by the app and by Docker', () => {
  // Docker Compose knows no other quotes, and in double quotes it replaces $ and \\. It was compared with 400 values.
  const same = { "Ana O'Brien": `"Ana O'Brien"`, 'a$b "c" #1': `'a$b "c" #1'`, 'a\\b': `'a\\b'` };
  for (const [value, text] of Object.entries(same)) assert.equal(line(['NAME', value]), 'NAME=' + text);
  for (const value of [...Object.keys(same), "pa'ss$word", 'at the end \\', `it's "here"`]) {
    const text = line(['NAME', value]);
    assert.equal(parseEnv(text).NAME, value);
    assert.equal(/^# Docker reads the next value in another way/.test(text), !(value in same), value);
  }
  assert.match(line(['NAME', `'"\`$`]), /^# NAME could not be written here/);
});

test('every setting in docs/hosting.md is in a backup', () => {
  const table = /\n\| Name \|[\s\S]*?\n\n/.exec(fs.readFileSync(path.join(ROOT, 'docs/hosting.md'), 'utf8'))[0],
    names = table
      .split('\n')
      .flatMap(row => (row.split('|')[1]?.match(/`[A-Z_]+`/g) || []).map(name => name.slice(1, -1))),
    before = { ...process.env };
  assert.ok(names.length > 20);
  for (const name of names) process.env[name] = 'x';
  const { site, server } = settingsToKeep();
  for (const name of names) if (before[name] == null) delete process.env[name];
  Object.assign(process.env, before);
  assert.deepEqual(
    names.filter(name => ![...site, ...server].some(([kept]) => kept === name)),
    ['ADMIN_EMAIL', 'ADMIN_PASSWORD'],
  );
});
