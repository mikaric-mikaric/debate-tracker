'use strict';
// What the tests share: a server of their own with a temporary database, and people who use it.
//
//   const { sharedSite, ok, no } = require('./helpers');
//   const site = sharedSite();                          // one server for the tests of this file
//   test('…', async () => {
//     const coach = await site.signUp('coach', 'coach');
//     await ok(coach('POST', '/teams', { … }));         // must work
//     await no(coach('GET', '/admin'), 403);            // must be refused like this
//   });
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');

// Nothing here reaches other sites. The empty settings keep a .env file on this computer from changing the tests.
const SETTINGS = {
  HOST: '127.0.0.1',
  PORT: '0', // any free port
  NODE_NO_WARNINGS: '1',
  BACKUP: 'off',
  TRANSCRIBE: 'off',
  DIRECTORY: 'off',
  BASE_URL: '',
  TRUST_PROXY: '',
  SITE_OWNER: 'Test',
  CONTACT_EMAIL: 'help@x.org',
};
for (const k of 'SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASS SMTP_MAX_PER_HOUR MAIL_FROM'.split(' ')) SETTINGS[k] = '';
for (const k of 'GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET ADMIN_EMAIL ADMIN_PASSWORD'.split(' ')) SETTINGS[k] = '';

// The environment of a server or command that keeps its files in dir
const settingsFor = (dir, more = {}) => ({
  ...process.env,
  ...SETTINGS,
  DATA_DIR: dir,
  BACKUP_DIR: path.join(dir, 'backups'),
  ...more,
});

const tempDir = (name = 'test') => fs.mkdtempSync(path.join(os.tmpdir(), `debate-${name}-`)),
  removeDir = dir => fs.rmSync(dir, { recursive: true, force: true });

// Asks again until f gives something, for what the server does in the background
async function until(f, what = 'It', longest = 10000) {
  for (const end = Date.now() + longest; ;) {
    const r = await f();
    if (r) return r;
    if (Date.now() > end) throw new Error(`${what} did not happen in time.`);
    await new Promise(z => setTimeout(z, 25));
  }
}

// Runs node <file> <arguments> and gives { code, out, err }
const command = (env, ...args) =>
  new Promise(yes =>
    execFile(process.execPath, args, { cwd: ROOT, env }, (e, out, err) => yes({ code: e?.code ?? 0, out, err })),
  );

/* ---------- checks ---------- */

// The optional last argument says what is being checked; a failure shows it with the server's answer
const why = (...a) => a.filter(Boolean).join(': ');
async function ok(promise, what) {
  const r = await promise;
  assert.equal(r.status, 200, why(what, r.error));
  return r;
}
async function no(promise, status = 403, what) {
  const r = await promise;
  assert.equal(r.status, status, why(what, r.error));
  return r;
}

/* ---------- a browser ---------- */

// Gives a function that sends requests to the API and keeps the cookie, as a browser would:
// c('POST', '/teams', { name: 'A' }) gives { status, headers, …the JSON of the answer }, or for a file { status, headers, file }
function client(site) {
  let cookie = '';
  const type = data => (Buffer.isBuffer(data) ? 'application/octet-stream' : 'application/json');
  const body = data => (Buffer.isBuffer(data) || typeof data === 'string' ? data : JSON.stringify(data || {}));
  const c = async (method, url, data, headers = {}) => {
    const r = await fetch(site.root + '/api' + url, {
      method,
      headers: { 'Content-Type': type(data), cookie, ...headers },
      body: method === 'GET' ? undefined : body(data),
    });
    cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    const answer = { status: r.status, headers: r.headers };
    if (/json/.test(r.headers.get('content-type'))) return { ...answer, ...(await r.json()) };
    return { ...answer, file: Buffer.from(await r.arrayBuffer()) };
  };
  c.cookie = () => cookie;
  c.use = v => (cookie = v);
  // The answer as fetch gives it
  c.raw = (url, headers = {}) => fetch(site.root + '/api' + url, { headers: { cookie, ...headers } });
  // A request whose body is sent in parts: { req, answer }. The server may answer before the last part.
  c.open = (method, url, headers = {}) => {
    const req = http.request(site.root + '/api' + url, {
      method,
      headers: { cookie, 'Content-Type': 'application/octet-stream', ...headers },
    });
    const answer = new Promise((yes, fail) => {
      req.on('response', r => {
        let text = '';
        r.on('data', d => (text += d)).on('end', () => yes({ status: r.statusCode, ...JSON.parse(text) }));
      });
      req.on('error', fail); // after an answer this changes nothing
    });
    answer.catch(() => {});
    return { req, answer };
  };
  return c;
}

/* ---------- a server ---------- */

// A server that is not started yet. more: settings that differ. dir: a folder with data that already exists; it is kept.
// app: a folder with another copy of the app.
function newSite(more = {}, dir = null, app = ROOT) {
  const home = dir || tempDir(),
    env = settingsFor(home, more),
    open = []; // databases that a test looks into
  let child, ended;
  const site = {
    dir: home,
    env,
    root: '', // its address, such as http://127.0.0.1:40123
    said: '', // everything it wrote to its log
    async start() {
      child = spawn(process.execPath, ['server.js'], { cwd: app, env, stdio: ['ignore', 'pipe', 'pipe'] });
      ended = new Promise(yes => child.once('exit', yes));
      for (const stream of [child.stdout, child.stderr]) stream.on('data', d => (site.said += d));
      child.stderr.on('data', d => process.stderr.write(d)); // so a failed test shows it
      const from = site.said.length,
        address = () => /is running on (http:\S+)\n/.exec(site.said.slice(from))?.[1],
        stopped = () => child.exitCode != null || child.signalCode != null;
      await until(() => address() || stopped(), 'The start of the server');
      if (stopped()) assert.fail('The server stopped: ' + site.said);
      site.root = address();
      site.pid = child.pid;
      return site;
    },
    async stop(signal = 'SIGTERM') {
      while (open.length) open.pop().close();
      child?.kill(signal); // does nothing when it has stopped already
      return ended;
    },
    // Stops it for good
    async close() {
      await site.stop();
      if (!dir) removeDir(home);
    },
    client: () => client(site),
    // A database connection, to look at what is saved or to add what the app cannot (yet)
    db() {
      const db = new DatabaseSync(path.join(home, 'tracker.db'));
      db.exec('PRAGMA busy_timeout = 5000');
      open.push(db);
      return db;
    },
    // A speech written straight into the database, as transcription would leave it. Gives its number.
    addSpeech(user, more = {}) {
      const s = { user_id: user, uploaded: Date.now(), status: 'done', transcript: 'Text.', words: 1, ...more },
        names = Object.keys(s),
        db = site.db();
      const sql = `INSERT INTO speeches (${names}) VALUES (${names.map(() => '?')})`;
      return Number(db.prepare(sql).run(...Object.values(s)).lastInsertRowid);
    },
    heard: re => until(() => re.test(site.said), `"${re}" in the log`),
    createAdmin: (...args) => command(env, 'create-admin.js', ...args),

    /* people */
    async signUp(name, role, more = {}) {
      const c = site.client();
      c.password = 'long-password-1';
      await ok(c('POST', '/signup', { name, email: name + '@x.org', password: c.password, role, ...more }), name);
      return site.know(c);
    },
    // Signs in with a temporary password, and chooses another
    async signIn(username, temp) {
      const c = site.client();
      c.password = 'long-password-' + username;
      await ok(c('POST', '/login', { email: username + '@x.org', password: temp }), username);
      await ok(c('POST', '/password', { current: temp, next: c.password }), username);
      return site.know(c);
    },
    // Adds what /api/me says as c.me, with the id also as c.id
    async know(c) {
      c.me = (await ok(c('GET', '/me'))).user;
      c.id = c.me.id;
      return c;
    },
    // The admin boss@x.org. Later calls give the same one.
    admin: () =>
      (site.boss ??= (async () => {
        const { out } = await site.createAdmin('boss@x.org', 'Boss');
        return site.signIn('boss', /password: (\S+)/.exec(out)[1]);
      })()),
    // An account that the admin makes: make('ana', 'speaker') is ANA, ana@x.org
    async make(username, role, name = username.toUpperCase()) {
      const admin = await site.admin(),
        r = await ok(admin('POST', '/admin/users', { email: username + '@x.org', name, role }), username);
      return site.signIn(username, r.password);
    },
    // Several at the same time: makeAll('coach', 'cara', 'dino')
    makeAll: (role, ...usernames) => Promise.all(usernames.map(u => site.make(u, role))),
  };
  return site;
}
// A server for one test, which stops it when it ends
async function startSite(t, more, dir, app) {
  const site = newSite(more, dir, app);
  t.after(site.close);
  return site.start();
}
// One server for all tests of a file
function sharedSite(more) {
  const site = newSite(more);
  test.before(site.start);
  test.after(site.close);
  return site;
}

module.exports = { ROOT, settingsFor, tempDir, removeDir, command, until, ok, no, startSite, sharedSite };
