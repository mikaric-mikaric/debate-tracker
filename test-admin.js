'use strict';
// The control panel (people, roles, teams and groups), create-admin.js, accounts without email, and how the server
// answers requests it refuses: unknown addresses, wrong content types, other sites, bodies that are too large.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFile } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const http = require('node:http');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-admin-')),
  PORT = 18900 + (process.pid % 1000), // each test file has its own range, as they run at the same time
  root = `http://127.0.0.1:${PORT}`;
const env = {
  ...process.env,
  DATA_DIR: dir,
  PORT,
  HOST: '127.0.0.1',
  NODE_NO_WARNINGS: '1',
  BACKUP: 'off',
  TRANSCRIBE: 'off',
  DIRECTORY: 'off',
};
for (const k of ['SMTP_HOST', 'BASE_URL', 'GOOGLE_CLIENT_ID', 'ADMIN_EMAIL']) delete env[k];
let server,
  logged = '';
test.before(async () => {
  server = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stderr.on('data', d => (logged += d));
  await new Promise(r => server.stdout.once('data', r));
});
test.after(() => {
  if (server.exitCode == null) server.kill();
  db?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const client = () => {
  let cookie = '';
  const c = async (method, url, data, headers = {}) => {
    const r = await fetch(root + '/api' + url, {
      method,
      headers: { 'Content-Type': 'application/json', cookie, ...headers },
      body: method === 'GET' ? undefined : typeof data === 'string' ? data : JSON.stringify(data || {}),
    });
    const k = r.headers.get('set-cookie');
    if (k) cookie = k.split(';')[0];
    return { status: r.status, headers: r.headers, ...(await r.json()) };
  };
  c.cookie = () => cookie;
  c.use = v => (cookie = v);
  return c;
};
// The optional last argument says what is being checked; a failure shows it with the server's answer
const why = (...a) => a.filter(Boolean).join(': ');
const ok = async (p, what) => {
    const r = await p;
    assert.equal(r.status, 200, why(what, r.error));
    return r;
  },
  no = async (p, s = 403, what) => {
    const r = await p;
    assert.equal(r.status, s, why(what, r.error));
    return r;
  };
const command = (...a) =>
  new Promise(yes =>
    execFile(process.execPath, ['create-admin.js', ...a], { cwd: __dirname, env }, (e, out, err) =>
      yes({ code: e?.code ?? 0, out, err }),
    ),
  );
async function signIn(username, temp) {
  const c = client(),
    next = 'long-password-' + username;
  await ok(c('POST', '/login', { email: username + '@x.org', password: temp }));
  await ok(c('POST', '/password', { current: temp, next }));
  c.me = (await c('GET', '/me')).user;
  c.password = next;
  return c;
}
let admin, db;
const people = {};
async function make(username, role) {
  const r = await ok(admin('POST', '/admin/users', { email: username + '@x.org', name: username.toUpperCase(), role }));
  return (people[username] = await signIn(username, r.password));
}
const row = async email => (await ok(admin('GET', '/admin'))).users.find(u => u.email === email);

test('create-admin.js', async () => {
  let r = await command();
  assert.equal(r.code, 1);
  assert.match(r.err, /^Usage: node create-admin\.js <email> "Full name"/);
  assert.equal((await command('not-an-email')).code, 1);
  r = await command('Boss@x.org', ' Boss ');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Created admin "boss@x\.org"/);
  admin = await signIn('boss', /Temporary password: (\S+)/.exec(r.out)[1]);
  assert.equal(admin.me.name, 'Boss');
  assert.equal(admin.me.role, 'admin');
  db = new DatabaseSync(path.join(dir, 'tracker.db'));
  db.exec('PRAGMA busy_timeout = 5000');

  // Not for someone who already has another role
  await make('sam', 'speaker');
  r = await command('sam@x.org');
  assert.equal(r.code, 1);
  assert.match(r.err, /"sam@x\.org" already exists as a speaker/);
  assert.equal((await row('sam@x.org')).role, 'speaker');

  // Again for an admin: a new temporary password, signed out everywhere, Google disconnected
  db.prepare("UPDATE users SET google_sub = 'g-1' WHERE username = 'boss@x.org'").run();
  r = await command('boss@x.org');
  assert.match(r.out, /Password reset for admin "boss@x\.org"/);
  assert.match(r.out, /Google sign-in was disconnected/);
  await no(admin('GET', '/me'), 401, 'signed out');
  assert.equal(db.prepare("SELECT google_sub FROM users WHERE username = 'boss@x.org'").get().google_sub, null);
  r = await command('boss@x.org');
  assert.doesNotMatch(r.out, /Google/, 'only says so when it was connected');
  admin = await signIn('boss', /Temporary password: (\S+)/.exec(r.out)[1]);
});

test('people in the control panel: names, emails, roles, resets and deleting', async () => {
  const coach = await make('coach', 'coach'),
    ana = await make('ana', 'speaker'),
    ben = await make('ben', 'speaker');
  await no(admin('POST', '/admin/users', { email: 'ANA@x.org', name: 'Again', role: 'speaker' }), 400);
  await no(admin('POST', '/admin/users', { email: 'new@x.org', name: 'New', role: 'owner' }), 400);
  await no(admin('POST', '/admin/users', { email: 'new@x.org', name: 'x'.repeat(101), role: 'coach' }), 400);
  await no(admin('POST', '/admin/users', { email: 'new@x.org', name: '', role: 'coach' }), 400);
  assert.equal(await row('new@x.org'), undefined, 'nothing was made by a refused request');
  const team = (await ok(coach('POST', '/teams', { name: 'Pair', emails: [ana.me.email, ben.me.email] }))).id;
  const user = u => '/admin/users/' + u.me.id,
    edit = (u, more) => admin('PATCH', user(u), { name: u.me.name, email: u.me.email, role: u.me.role, ...more });

  // The list shows each person's teams
  assert.deepEqual((await row('ana@x.org')).teams, ['Pair']);
  assert.deepEqual((await row('coach@x.org')).teams, ['Pair']);

  // A new name keeps the email confirmed; a new email needs confirming again, and is the one to sign in with
  db.prepare('UPDATE users SET verified = 1 WHERE id = ?').run(ben.me.id);
  await ok(edit(ben, { name: '  Benjamin ' }));
  let r = await row('ben@x.org');
  assert.equal(r.name, 'Benjamin');
  assert.equal(r.verified, true);
  await no(edit(ben, { email: 'ana@x.org' }), 400);
  await no(edit(ben, { email: 'not an email' }), 400);
  await ok(edit(ben, { name: 'Benjamin', email: 'Benny@X.org' }));
  r = await row('benny@x.org');
  assert.equal(r.verified, false);
  await no(client()('POST', '/login', { email: 'ben@x.org', password: ben.password }), 401);
  await ok(client()('POST', '/login', { email: 'benny@x.org', password: ben.password }));
  ben.me.email = 'benny@x.org';

  // A role changes only when the person's teams still make sense
  await no(edit(ana, { role: 'boss' }), 400);
  r = await no(edit(ana, { role: 'coach' }), 400);
  assert.equal(r.error, 'Replace this person in their teams first: Pair.');
  r = await no(edit(coach, { role: 'speaker' }), 400);
  assert.equal(r.error, 'Replace this person in their teams first: Pair.');
  assert.equal((await row('coach@x.org')).role, 'coach');
  await ok(edit(coach, { role: 'admin' }), 'an admin may coach a team');
  assert.equal((await ok(coach('GET', '/admin'))).teams.length, 1, 'and opens the control panel at once');
  await ok(edit(admin, { role: 'coach' }), 'no longer the only admin');
  await no(admin('GET', '/admin'));
  const boss = admin;
  admin = coach;
  await ok(edit(boss, { role: 'admin' }), 'and back');
  admin = boss;
  const sam = people.sam;
  await ok(edit(sam, { role: 'coach' }), 'a speaker without teams may become a coach');
  sam.me.role = 'coach';
  await ok(sam('POST', '/teams', { name: 'Solo', emails: [ana.me.email] }));
  for (const u of ['/admin/users/999999', '/admin/users/999999/reset'])
    await no(admin(u.endsWith('reset') ? 'POST' : 'DELETE', u), 404);
  await no(admin('PATCH', '/admin/users/999999', { name: 'X', email: 'x@x.org', role: 'coach' }), 404);

  // A reset: a new temporary password, signed out, the calendar link turned off
  const feed = (await ok(ana('POST', '/me/calendar'))).calendar,
    ics = () => fetch(`${root}/cal/${feed}.ics`).then(x => x.status);
  assert.equal(await ics(), 200);
  const temp = (await ok(admin('POST', user(ana) + '/reset'))).password;
  await no(ana('GET', '/me'), 401);
  assert.equal(await ics(), 404);
  await no(client()('POST', '/login', { email: 'ana@x.org', password: ana.password }), 401);
  const back = client();
  await ok(back('POST', '/login', { email: 'ana@x.org', password: temp }));
  r = await no(back('GET', '/teams/' + team));
  assert.equal(r.error, 'Choose a new password first.');
  assert.deepEqual((await ok(back('GET', '/me'))).teams, [], 'nothing else before the new password');

  // Deleting: not while they are in a team, never oneself; their unfinished speeches go with them
  r = await no(admin('DELETE', user(ana)), 400);
  assert.equal(r.error, 'Replace this person in their teams first: Pair, Solo.');
  await no(admin('DELETE', '/admin/users/' + admin.me.id), 400);
  await ok(sam('DELETE', '/teams/' + (await sam('GET', '/me')).teams[0].id));
  await ok(coach('DELETE', '/teams/' + team));
  db.prepare("INSERT INTO speeches (user_id, uploaded, status) VALUES (?, ?, 'queued')").run(ana.me.id, Date.now());
  await ok(admin('DELETE', user(ana)));
  assert.equal(await row('ana@x.org'), undefined);
  assert.equal(db.prepare('SELECT count(*) n FROM speeches WHERE user_id = ?').get(ana.me.id).n, 0);
  await no(back('GET', '/me'), 401);
  await no(admin('DELETE', user(ana)), 404);
});

test('teams of 1 to 5 and groups of 5 to 30 in the control panel', async () => {
  // The pupils only need accounts, so they are made at once and never sign in
  const coach = await make('trainer', 'coach');
  await Promise.all(
    Array.from({ length: 31 }, (_, i) =>
      ok(admin('POST', '/admin/users', { email: `p${i}@x.org`, name: 'P' + i, role: 'speaker' })),
    ),
  );
  const users = (await ok(admin('GET', '/admin'))).users,
    s = Array.from({ length: 31 }, (_, i) => ({ me: users.find(u => u.email === `p${i}@x.org`) }));
  const ids = (n, from = 0) => s.slice(from, from + n).map(x => x.me.id);
  const save = (body, id) =>
    admin(id ? 'PATCH' : 'POST', '/admin/teams' + (id ? '/' + id : ''), { coach: coach.me.id, ...body });
  const team = (await ok(save({ name: 'Solo', speakers: ids(1) }))).id;
  await ok(save({ name: 'Solo', speakers: ids(5) }, team));
  let r = await no(save({ name: 'Solo', speakers: ids(6) }, team), 400);
  assert.equal(r.error, 'A team has from 1 to 5 speakers.');
  r = await no(save({ name: 'Solo', speakers: [] }, team), 400);
  assert.equal(r.error, 'A team has from 1 to 5 speakers.');
  r = await no(save({ name: 'solo', speakers: ids(1) }), 400);
  assert.equal(r.error, 'This coach already has a team with that name.');
  r = await no(save({ name: 'Mixed', speakers: [s[0].me.id, people.sam.me.id] }), 400);
  assert.equal(r.error, 'Every pupil must have the speaker role.');
  r = await no(save({ name: 'Mixed', coach: s[0].me.id, speakers: ids(2) }), 400);
  assert.equal(r.error, 'The coach must have the coach or admin role.');

  // A group, named by ids and emails together; its kind stays when it is changed
  r = await no(save({ name: 'Class', kind: 'group', speakers: ids(4) }), 400);
  assert.equal(r.error, 'A group has from 5 to 30 students.');
  await no(save({ name: 'Class', kind: 'group', speakers: ids(31) }), 400);
  const group = (await ok(save({ name: 'Class', kind: 'group', speakers: [...ids(3), s[3].me.email, s[4].me.email] })))
    .id;
  await ok(save({ name: 'Class', kind: 'team', speakers: ids(30) }, group));
  r = await no(save({ name: 'Class', speakers: ids(4) }, group), 400);
  assert.equal(r.error, 'A group has from 5 to 30 students.', 'still a group');
  const list = (await ok(admin('GET', '/admin'))).teams;
  const g = list.find(t => t.id === group),
    t = list.find(x => x.id === team);
  assert.deepEqual([g.kind, g.size, t.kind, t.size], ['group', 30, 'team', 5]);
  assert.equal(g.speakers[0].email, 'p0@x.org', 'admins see the emails');
  assert.equal(g.coach.name, 'TRAINER');

  // A coach who types many emails without an account is slowed down
  const typist = await make('typist', 'coach');
  for (let i = 0; i < 30; i++)
    await no(typist('POST', '/teams', { name: 'T' + i, emails: ['nobody' + i + '@x.org'] }), 400);
  r = await no(typist('POST', '/teams', { name: 'T', emails: [s[0].me.email] }), 429);
  assert.match(r.error, /^Too many emails without an account/);

  // Default skills: at most 100
  for (let i = 0; i < 100; i++) await ok(admin('POST', '/admin/skills', { name: 'Skill ' + i }));
  r = await no(admin('POST', '/admin/skills', { name: 'One more' }), 400);
  assert.equal(r.error, 'There are too many default skills.');
  await no(admin('POST', '/admin/skills/1/move', { by: 0 }), 400);
});

test('accounts on a site without email, and the limits on guessing', async () => {
  const anyone = client();
  let r = await no(anyone('POST', '/forgot', { email: 'boss@x.org' }), 400);
  assert.match(r.error, /^This site cannot send email/);
  r = await no(people.sam('POST', '/me/confirm'), 400);
  assert.equal(r.error, 'This site cannot send email to you.');
  assert.deepEqual(await ok(anyone('GET', '/config')).then(x => [x.google, x.mail]), [false, false]);

  // Google sign-in stays off unless it is set up completely, and only with https (http:// only on this computer)
  const google = more =>
    new Promise(yes =>
      execFile(
        process.execPath,
        ['-e', "console.log(require('./lib/google').googleOn)"],
        { cwd: __dirname, env: { ...env, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret', ...more } },
        (e, out, err) => yes([out.trim(), err]),
      ),
    );
  for (const more of [
    { BASE_URL: 'http://debate.example.com' },
    { BASE_URL: 'https://x.org', GOOGLE_CLIENT_SECRET: '' },
  ]) {
    const [on, said] = await google(more);
    assert.equal(on, 'false', JSON.stringify(more));
    assert.match(said, /Google sign-in is off/);
  }
  assert.deepEqual(await google({ BASE_URL: 'http://localhost:3000/' }), ['true', '']);
  assert.deepEqual(await google({ BASE_URL: 'https://debate.example.com' }), ['true', '']);

  // Signing out ends the session on the server, so a copy of the cookie stops working too
  const sam = people.sam,
    copy = client();
  copy.use(sam.cookie());
  await ok(copy('GET', '/me'));
  r = await ok(sam('POST', '/logout'));
  assert.match(r.headers.get('set-cookie'), /^sid=; .*Max-Age=0/);
  await no(copy('GET', '/me'), 401);
  await ok(client()('POST', '/logout'), 'also when not signed in');

  // Changing the password: the current one is needed, the new one must differ, and wrong guesses are limited
  const c = client();
  await ok(c('POST', '/login', { email: 'sam@x.org', password: sam.password }));
  r = await no(c('POST', '/password', { current: sam.password, next: sam.password }), 400);
  assert.equal(r.error, 'Choose a password different from the current one.');
  for (let i = 0; i < 10; i++) {
    r = await no(c('POST', '/password', { current: 'wrong', next: 'long-password-x' }), 400);
    assert.equal(r.error, 'The current password is wrong.');
  }
  r = await no(c('POST', '/password', { current: sam.password, next: 'long-password-x' }), 429, 'even the right one');
  await ok(c('GET', '/me'), 'still signed in');
  await ok(client()('POST', '/login', { email: 'sam@x.org', password: sam.password }), 'and nothing changed');

  // Sign-ups: 60 from one network in 15 minutes. Refused ones count too.
  const join = () =>
    anyone('POST', '/signup', { name: 'Again', email: 'sam@x.org', password: 'long-password-1', role: 'speaker' });
  for (let i = 0; i < 60; i++) assert.equal((await join()).status, 400);
  r = await no(join(), 429);
  assert.match(r.error, /^Too many new accounts from this network/);
});

test('how the server answers what it refuses', async () => {
  const raw = (method, url, headers, body) =>
    fetch(root + url, { method, headers, body }).then(async r => ({
      status: r.status,
      headers: r.headers,
      body: await r.text(),
    }));
  const json = { 'Content-Type': 'application/json' };
  let r = await raw('GET', '/api/nothing-here');
  assert.equal(r.status, 404);
  assert.deepEqual(JSON.parse(r.body), { error: 'Not found.' });
  assert.equal(r.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'.*frame-ancestors 'none'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('referrer-policy'), 'same-origin');
  assert.equal((await raw('DELETE', '/api/login', json)).status, 404, 'a known address with another method');
  assert.equal((await raw('PUT', '/api/config', json, '{}')).status, 404);

  // Other sites cannot send requests with a session, nor forms, which cannot send JSON
  const login = JSON.stringify({ email: 'boss@x.org', password: 'wrong' });
  for (const site of ['cross-site', 'same-site', 'none']) {
    r = await raw('POST', '/api/login', { ...json, 'Sec-Fetch-Site': site }, login);
    assert.equal(r.status, 403, site);
    assert.equal(JSON.parse(r.body).error, 'You do not have permission to do that.');
  }
  assert.equal((await raw('POST', '/api/login', { ...json, 'Sec-Fetch-Site': 'same-origin' }, login)).status, 401);
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x'])
    assert.equal((await raw('POST', '/api/login', { 'Content-Type': type }, login)).status, 403, type);
  assert.equal(
    (await raw('POST', '/api/login', { 'Content-Type': 'application/json; charset=utf-8' }, login)).status,
    401,
  );
  // A file upload takes raw bytes only, and JSON takes JSON only
  const coach = people.trainer;
  r = await coach('POST', '/ref-files?name=a.txt', 'hello');
  assert.equal(r.status, 403);
  r = await coach('POST', '/login', '{}', { 'Content-Type': 'application/octet-stream' });
  assert.equal(r.status, 403);

  // What is sent must be a JSON object, and not too large
  for (const body of ['{', 'null', '"text"', '12'])
    assert.deepEqual(
      [(r = await raw('POST', '/api/login', json, body)).status, JSON.parse(r.body).error],
      [400, 'The request was not valid.'],
      body,
    );
  r = await raw('POST', '/api/login', json, JSON.stringify({ email: 'x'.repeat(300001) }));
  assert.deepEqual([r.status, JSON.parse(r.body).error], [413, 'That is too much text.']);
  // A long import fits in a longer request, up to 1.5 MB
  const team = (await ok(coach('GET', '/me'))).teams.find(t => t.name === 'Solo').id,
    lines = n => Array.from({ length: n }, (_, i) => `THW motion ${i} ` + 'x'.repeat(980)).join('\n');
  r = await ok(coach('POST', '/motions/import', { lines: lines(400), teams: [team] }));
  assert.equal(r.added, 400, 'about 400 KB');
  r = await no(coach('POST', '/motions/import', { lines: lines(1600), teams: [team] }), 413);
  assert.equal(r.error, 'That is too much text.');

  // A refused upload is answered at once, and the connection is closed, so the rest is not sent for nothing
  const answer = await new Promise((yes, fail) => {
    const q = http.request(root + '/api/ref-files?name=big.txt', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': 21 * 1024 * 1024,
        cookie: coach.cookie(),
      },
    });
    q.on('response', res => {
      let b = '';
      res
        .on('data', d => (b += d))
        .on('end', () => yes({ status: res.statusCode, connection: res.headers.connection, b }));
    });
    q.on('error', fail);
    q.write('a'.repeat(1000));
  });
  assert.deepEqual(answer, {
    status: 413,
    connection: 'close',
    b: JSON.stringify({ error: 'This file is larger than 20 MB.' }),
  });

  // A browser that goes away in the middle of a request: the server notes it and carries on
  await new Promise(yes => {
    const q = http.request(root + '/api/login', {
      method: 'POST',
      headers: { ...json, 'Content-Length': 1000 },
    });
    q.on('error', () => yes());
    q.write('{"email":');
    setTimeout(() => {
      q.destroy();
      yes();
    }, 50);
  });
  for (let i = 0; i < 100 && !/POST \/api\/login/.test(logged); i++) await new Promise(z => setTimeout(z, 20));
  assert.match(logged, /POST \/api\/login .*aborted/);
  await ok(client()('GET', '/config'));
  assert.doesNotMatch(logged, /Something went wrong/);

  // Stopping: open requests end and the server exits cleanly
  const exit = new Promise(yes => server.once('exit', (code, signal) => yes([code, signal])));
  server.kill('SIGTERM');
  assert.deepEqual(await exit, [0, null]);
});
