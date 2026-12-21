'use strict';
// The Calendar tab, planned tournaments, and skill levels from 1 to 10 with their history. Uses a temporary database.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

// Ports: each test file has its own thousand. test.js uses 3900 and also its port + 1000 to 1003 for extra servers (4900 to 5902); the others use 5900 to 8900. So this one uses 9900.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-cal-')),
  PORT = 9900 + (process.pid % 1000),
  base = `http://127.0.0.1:${PORT}/api`;
// Debate Directory is on, but cannot be reached: the records the test saves itself are what the calendar uses
const env = {
  ...process.env,
  DATA_DIR: dir,
  BACKUP_DIR: path.join(dir, 'backups'),
  PORT,
  HOST: '127.0.0.1',
  NODE_NO_WARNINGS: '1',
  BACKUP: 'off',
  TRANSCRIBE: 'off',
  DIRECTORY_URL: 'http://127.0.0.1:1',
};
let server;
test.before(async () => {
  server = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => server.stdout.once('data', r));
});
test.after(() => {
  server.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});

const client = () => {
  let cookie = '';
  return async (method, url, data) => {
    const r = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', cookie },
      body: method === 'GET' ? undefined : JSON.stringify(data || {}),
    });
    const c = r.headers.get('set-cookie');
    if (c) cookie = c.split(';')[0];
    return { status: r.status, ...(await r.json()) };
  };
};
async function signIn(username, temp) {
  const c = client();
  assert.equal((await c('POST', '/login', { email: username + '@x.org', password: temp })).status, 200);
  assert.equal((await c('POST', '/password', { current: temp, next: 'long-password-' + username })).status, 200);
  c.me = (await c('GET', '/me')).user;
  return c;
}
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

test('calendar, planned tournaments and level history', async () => {
  const out = execFileSync(process.execPath, ['create-admin.js', 'boss@x.org', 'Boss'], {
    cwd: __dirname,
    env,
  }).toString();
  const admin = await signIn('boss', /password: (\S+)/.exec(out)[1]);
  const make = async (username, role) => {
    const r = await ok(
      admin('POST', '/admin/users', { email: username + '@x.org', name: username.toUpperCase(), role }),
    );
    return signIn(username, r.password);
  };
  const [c, c2, a, b, x] = [
    await make('cc', 'coach'),
    await make('c2', 'coach'),
    await make('aa', 'speaker'),
    await make('bb', 'speaker'),
    await make('xx', 'speaker'),
  ];
  const t = (
    await ok(admin('POST', '/admin/teams', { name: 'T', coach: c.me.id, speaker1: a.me.id, speaker2: b.me.id }))
  ).id;
  await ok(admin('POST', '/admin/teams', { name: 'Other', coach: c2.me.id, speaker1: x.me.id, speaker2: b.me.id }));
  const cal = (w, from, to, tz = 0) => w('GET', `/teams/${t}/calendar?from=${from}&to=${to}&tz=${tz}`);

  // Levels go from 1 to 10. Each change of level is kept; a change to the note alone is not.
  await ok(c('POST', '/skills', { name: 'Rebuttal', teams: [t] }));
  const sk = (await ok(a('GET', '/teams/' + t))).skills[0].id;
  const lvl = (w, u, level, note = '') => w('PUT', `/skills/${sk}/levels/${u.me.id}`, { level, note });
  for (const v of [0, 11, 2.5, '3']) await no(lvl(a, a, v), 400);
  await ok(lvl(a, a, 3));
  await ok(lvl(a, a, 3, 'only the note'));
  await ok(lvl(a, a, 10));
  await ok(lvl(a, a, null, 'cleared'));
  await ok(lvl(admin, b, 7));
  assert.equal((await ok(b('GET', '/teams/' + t))).skills[0].levels[b.me.id].level, 7);
  const now = new Date().toISOString().slice(0, 10),
    month = now.slice(0, 7);
  let v = await ok(cal(a, month + '-01', now));
  assert.deepEqual(
    v.levels.map(l => [l.user, l.skill, l.before, l.after, l.date]),
    [
      [a.me.id, 'Rebuttal', null, 3, now],
      [a.me.id, 'Rebuttal', 3, 10, now],
      [a.me.id, 'Rebuttal', 10, null, now],
      [b.me.id, 'Rebuttal', null, 7, now],
    ],
  );
  assert.deepEqual(
    v.speakers.map(s => s.name),
    ['AA', 'BB'],
  );
  assert.equal(v.directory, true);

  // The team sees its calendar; nobody else does. Ranges are checked.
  for (const w of [a, b, c, admin]) await ok(cal(w, '2026-03-01', '2026-04-30'));
  await no(cal(x, '2026-03-01', '2026-04-30'), 404);
  await no(cal(c2, '2026-03-01', '2026-04-30'), 404);
  await no(cal(client(), '2026-03-01', '2026-04-30'), 401);
  for (const [f, to, tz] of [
    ['2026-02-30', '2026-03-31', 0],
    ['2026-04-01', '2026-03-01', 0],
    ['2025-01-01', '2026-03-01', 0],
    ['2026-03-01', '2026-03-31', 2000],
    ['2026-03-01', '2026-03-31', 'x'],
  ])
    await no(cal(a, f, to, tz), 400);
  await no(a('GET', `/teams/${t}/calendar`), 400);

  // Planned tournaments: a speaker for themselves (and, ticked, their partner), a coach or admin for either speaker
  const plan = (w, body) => w('POST', `/teams/${t}/plans`, body);
  await ok(plan(a, { name: 'Future Open', start: '2026-04-25', end: '2026-04-26', partner: true }));
  await no(plan(a, { name: 'For B', start: '2026-04-10', user: b.me.id }));
  await no(plan(x, { name: 'Outsider', start: '2026-04-10' }), 404);
  await no(plan(c, { name: 'Not in team', start: '2026-04-10', user: x.me.id }), 404);
  await no(plan(c2, { name: 'Other coach', start: '2026-04-10', user: b.me.id }), 404);
  await ok(plan(c, { name: 'Belgrade', start: '2026-03-13', user: b.me.id }));
  await ok(plan(admin, { name: 'Same day', start: '2026-04-11', end: '2026-04-11', user: a.me.id }));
  for (const bad of [
    { name: '', start: '2026-04-01' },
    { name: 'X', start: '2026-04-31' },
    { name: 'X', start: '2026-04-05', end: '2026-04-04' },
    { name: 'X', start: '2026-04-01', end: '2026-05-03' },
    { name: 'x'.repeat(201), start: '2026-04-01' },
  ])
    await no(plan(a, bad), 400);

  // Speeches and Debate Directory records, saved straight into the database
  const db = new DatabaseSync(path.join(dir, 'tracker.db'));
  db.exec('PRAGMA busy_timeout = 5000');
  const speech = db.prepare(
    "INSERT INTO speeches (user_id, uploaded, tournament, tournament_date, status) VALUES (?, ?, ?, ?, 'done')",
  );
  speech.run(a.me.id, 1, 'Open', '2026-03-14');
  speech.run(b.me.id, 1, 'Open', '2026-03-14');
  speech.run(b.me.id, 1, 'Club Cup', '2026-03-20');
  speech.run(a.me.id, Date.UTC(2026, 2, 5, 23, 30), '', ''); // practice, half past midnight in Belgrade
  db.prepare(
    "INSERT INTO speeches (user_id, uploaded, tournament, tournament_date, status) VALUES (?, 1, 'Half sent', '2026-03-21', 'uploading')",
  ).run(a.me.id);
  speech.run(x.me.id, 1, 'Not this team', '2026-03-14');
  db.prepare('INSERT INTO directory_records (user_id, version, json) VALUES (?, ?, ?)').run(
    a.me.id,
    'v',
    JSON.stringify({
      status: 'found',
      tours: [
        { date: '2026-03-13', name: 'Belgrade Open' },
        { date: '2026-04-02', name: 'Novi Sad Cup' },
        { date: '2025-01-01', name: 'Long ago' },
      ],
    }),
  );
  await ok(
    c('POST', '/items', {
      kind: 'debate',
      link: 'youtu.be/abc',
      motion: 'THW ban cars',
      comment: '',
      due: '2026-03-10',
      teams: [t],
    }),
  );
  const item = (await ok(a('GET', '/teams/' + t))).debates[0].id;
  await ok(a('PUT', `/items/${item}/done/${a.me.id}`, { date: '2026-03-09' }));

  v = await ok(cal(b, '2026-03-01', '2026-04-30', -60));
  const tours = v.tours.map(x => [x.kind, x.name, x.date, x.end]);
  assert.deepEqual(
    tours,
    [
      ['both', 'Belgrade Open', '2026-03-13', ''],
      ['recorded', 'Club Cup', '2026-03-20', ''],
      ['directory', 'Novi Sad Cup', '2026-04-02', ''],
      ['planned', 'Same day', '2026-04-11', ''],
      ['planned', 'Future Open', '2026-04-25', '2026-04-26'],
      ['planned', 'Future Open', '2026-04-25', '2026-04-26'],
    ],
    'the plan for 13 March gives way to the tournament; a one-day plan has no last day',
  );
  const both = v.tours[0];
  assert.deepEqual(both.also, ['Open']);
  assert.equal(both.speeches, 2);
  assert.deepEqual(both.speakers.sort(), [a.me.id, b.me.id].sort());
  assert.deepEqual(
    v.tours.filter(x => x.plan).map(x => [x.speakers[0] === a.me.id ? 'a' : 'b', x.can]),
    [
      ['a', false],
      ['a', false],
      ['b', true],
    ],
    'b changes only their own plans',
  );
  assert.deepEqual(
    v.practice.map(p => [p.user, p.date]),
    [[a.me.id, '2026-03-06']],
  );
  assert.deepEqual(
    v.items.map(i => [i.title, i.due]),
    [['THW ban cars', '2026-03-10']],
  );
  assert.deepEqual(
    v.done.map(d => [d.user, d.date, d.title]),
    [[a.me.id, '2026-03-09', 'THW ban cars']],
  );
  assert.equal(
    (await ok(cal(b, '2026-03-01', '2026-04-30', 0))).practice[0].date,
    '2026-03-05',
    'the day follows the time zone',
  );
  assert.deepEqual(
    (await ok(cal(c, '2026-03-14', '2026-03-31'))).tours.map(x => x.name),
    ['Club Cup'],
    'a tournament is shown on its first day only',
  );
  assert.deepEqual(
    (await ok(cal(c, '2026-04-26', '2026-05-31'))).tours.map(x => [x.name, x.can]),
    [
      ['Future Open', true],
      ['Future Open', true],
    ],
    'a plan shows while any of its days is in view',
  );

  // Changing and deleting plans: the speaker, their coach and admins; the partner and others cannot
  const [pa, pb] = (await ok(cal(a, '2026-04-25', '2026-04-25'))).tours
    .sort((p, q) => (p.speakers[0] === a.me.id ? -1 : 1) - (q.speakers[0] === a.me.id ? -1 : 1))
    .map(x => x.plan);
  const edit = (w, id) => w('PATCH', '/plans/' + id, { name: 'Future Open 2', start: '2026-04-24', end: '2026-04-26' });
  await no(edit(b, pa));
  await no(edit(x, pa), 404);
  await no(edit(c2, pa), 404);
  await no(a('PATCH', '/plans/' + pa, { name: 'X', start: '2026-04-24', end: '2026-04-01' }), 400);
  await ok(edit(a, pa));
  await ok(edit(c, pb));
  await no(a('PATCH', '/plans/999999', { name: 'X', start: '2026-04-24' }), 404);
  assert.deepEqual(
    (await ok(cal(a, '2026-04-24', '2026-04-24'))).tours.map(x => [x.name, x.end]),
    [
      ['Future Open 2', '2026-04-26'],
      ['Future Open 2', '2026-04-26'],
    ],
  );
  await no(b('DELETE', '/plans/' + pa));
  await ok(a('DELETE', '/plans/' + pa));
  await ok(admin('DELETE', '/plans/' + pb));
  await no(a('DELETE', '/plans/' + pa), 404);
  assert.deepEqual((await ok(cal(a, '2026-04-24', '2026-04-24'))).tours, []);

  // Deleting the skill deletes its level history too
  await ok(c('DELETE', '/skills/' + sk));
  assert.deepEqual((await ok(cal(a, month + '-01', now))).levels, []);
  assert.equal(db.prepare('SELECT count(*) n FROM level_changes').get().n, 0);
  db.close();
});

test('calendar link for Google Calendar', async () => {
  const out = execFileSync(process.execPath, ['create-admin.js', 'feed-boss@x.org', 'Boss'], {
    cwd: __dirname,
    env,
  }).toString();
  const admin = await signIn('feed-boss', /password: (\S+)/.exec(out)[1]);
  const make = async (username, role, name) => {
    const r = await ok(admin('POST', '/admin/users', { email: username + '@x.org', name, role }));
    return signIn(username, r.password);
  };
  const coach = await make('fc', 'coach', 'Coach Cole'),
    ana = await make('fa', 'speaker', 'Ana Petrović'),
    ben = await make('fb', 'speaker', 'Ben Brown');
  const team = (
    await ok(
      admin('POST', '/admin/teams', { name: 'Lions', coach: coach.me.id, speaker1: ana.me.id, speaker2: ben.me.id }),
    )
  ).id;
  const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const item = (kind, due, text) =>
    ok(
      coach('POST', '/items', {
        kind,
        link: 'youtu.be/' + text.length,
        motion: kind === 'debate' ? text : '',
        comment: kind === 'material' ? text : '',
        due,
        teams: [team],
      }),
    );
  await item('debate', day(10), 'THW ban homework; really, now');
  await item('material', day(12), 'Read the guide');
  await item('debate', day(-10), 'An old one');
  const ids = Object.fromEntries((await ok(ana('GET', '/teams/' + team))).debates.map(d => [d.motion, d.id]));
  await ok(ana('PUT', `/items/${ids['THW ban homework; really, now']}/done/${ana.me.id}`, { date: day(0) }));
  await ok(ana('POST', `/teams/${team}/plans`, { name: 'Belgrade Open', start: day(20), end: day(21), partner: true }));
  await ok(ben('POST', `/teams/${team}/plans`, { name: 'Ben only', start: day(30) }));

  // Turning it on gives a private address; only speakers and coaches have one
  const feed = async w => (await ok(w('POST', '/me/calendar'))).calendar;
  await no(admin('POST', '/me/calendar'), 400);
  await no(client()('POST', '/me/calendar'), 401);
  const [fa, fb, fc] = [await feed(ana), await feed(ben), await feed(coach)];
  assert.match(fa, /^[\w-]{43}$/);
  assert.equal((await ok(ana('GET', '/me'))).user.calendar, fa);
  assert.equal(
    (await ok(admin('GET', '/admin'))).users.some(u => 'calendar' in u),
    false,
    'admins do not see the links',
  );
  const read = async token => {
    const r = await fetch(`http://127.0.0.1:${PORT}/cal/${token}.ics`);
    return { status: r.status, type: r.headers.get('content-type'), text: await r.text() };
  };
  const summaries = text => [...text.matchAll(/^SUMMARY:(.*)$/gm)].map(m => m[1].trim());

  // Ana ticked the debate off, so she gets only the material and her own plan; Ben gets both items and both his plans
  let r = await read(fa);
  assert.equal(r.status, 200);
  assert.match(r.type, /^text\/calendar/);
  assert.match(r.text, /^BEGIN:VCALENDAR\r\n/);
  assert.ok(r.text.endsWith('END:VCALENDAR\r\n'));
  assert.ok(
    r.text.split('\r\n').every(l => Buffer.byteLength(l) <= 75),
    'long lines are folded',
  );
  assert.deepEqual(summaries(r.text), ['Learning material: Read the guide', 'Belgrade Open']);
  assert.match(
    r.text,
    new RegExp(`DTSTART;VALUE=DATE:${day(20).replaceAll('-', '')}\r\nDTEND;VALUE=DATE:${day(22).replaceAll('-', '')}`),
  );
  r = await read(fb);
  assert.deepEqual(summaries(r.text), [
    'Debate to watch: THW ban homework\\; really\\, now',
    'Learning material: Read the guide',
    'Belgrade Open',
    'Ben only',
  ]);
  // The coach: everything not done by both, each plan once with the speakers' first names, and the team name
  r = await read(fc);
  assert.deepEqual(summaries(r.text), [
    'Debate to watch: THW ban homework\\; really\\, now (Lions)',
    'Learning material: Read the guide (Lions)',
    'Belgrade Open (Ana\\, Ben\\, Lions)',
    'Ben only (Ben\\, Lions)',
  ]);
  await ok(ben('PUT', `/items/${ids['THW ban homework; really, now']}/done/${ben.me.id}`, { date: day(0) }));
  assert.equal(summaries((await read(fc)).text).length, 3, 'gone once both speakers are done');

  // In the person's language
  await ok(ana('PUT', '/me/language', { lang: 'sr-Latn' }));
  assert.deepEqual(summaries((await read(fa)).text), ['Materijal za učenje: Read the guide', 'Belgrade Open']);

  // Turning it off, or making a new link, stops the old address; unknown addresses get nothing
  await ok(ana('DELETE', '/me/calendar'));
  assert.equal((await read(fa)).status, 404);
  const fb2 = await feed(ben);
  assert.notEqual(fb2, fb);
  assert.equal((await read(fb)).status, 404);
  assert.equal((await read(fb2)).status, 200);
  assert.equal((await read('x'.repeat(43))).status, 404);
  // An admin's password reset turns it off too
  await ok(admin('POST', `/admin/users/${coach.me.id}/reset`));
  assert.equal((await read(fc)).status, 404);
});
