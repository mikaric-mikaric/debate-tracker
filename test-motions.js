'use strict';
// The motion bank: who adds and sees motions, checks, several teams at once, imports, practised marks and privacy in a group.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-motions-')),
  PORT = 13900 + (process.pid % 1000), // each test file has its own range, as they run at the same time
  base = `http://127.0.0.1:${PORT}/api`;
const env = {
  ...process.env,
  DATA_DIR: dir,
  BACKUP_DIR: path.join(dir, 'backups'),
  PORT,
  HOST: '127.0.0.1',
  NODE_NO_WARNINGS: '1',
  BACKUP: 'off',
  TRANSCRIBE: 'off',
  DIRECTORY: 'off',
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
  const c = async (method, url, data, headers = {}) => {
    const r = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', cookie, ...headers },
      body: method === 'GET' ? undefined : Buffer.isBuffer(data) ? data : JSON.stringify(data || {}),
    });
    const k = r.headers.get('set-cookie');
    if (k) cookie = k.split(';')[0];
    if (!/json/.test(r.headers.get('content-type')))
      return { status: r.status, headers: r.headers, file: Buffer.from(await r.arrayBuffer()) };
    return { status: r.status, ...(await r.json()) };
  };
  c.raw = (url, headers = {}) => fetch(base + url, { headers: { cookie, ...headers } });
  return c;
};
async function signIn(username, temp) {
  const c = client(),
    next = 'long-password-' + username;
  assert.equal((await c('POST', '/login', { email: username + '@x.org', password: temp })).status, 200);
  assert.equal((await c('POST', '/password', { current: temp, next })).status, 200);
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

test('the motion bank', async () => {
  const out = execFileSync(process.execPath, ['create-admin.js', 'boss@x.org', 'Boss'], { cwd: __dirname, env });
  const admin = await signIn('boss', /password: (\S+)/.exec(out.toString())[1]);
  const make = async (username, role) => {
    const r = await admin('POST', '/admin/users', { email: username + '@x.org', name: username.toUpperCase(), role });
    assert.equal(r.status, 200, r.error);
    return signIn(username, r.password);
  };
  const coach = await make('coach', 'coach'),
    other = await make('other', 'coach'),
    s = [];
  s.push(...(await Promise.all(Array.from({ length: 8 }, (_, i) => make('s' + i, 'speaker'))))); // at once, to save time
  const emails = (n, from = 0) => s.slice(from, from + n).map(x => x.me.email);
  const team = (await ok(coach('POST', '/teams', { name: 'Trio', emails: emails(3) }))).id,
    group = (await ok(coach('POST', '/teams', { name: 'Class', kind: 'group', emails: emails(5, 3) }))).id,
    elsewhere = (await ok(other('POST', '/teams', { name: 'Other', emails: emails(1, 7) }))).id;
  const bank = async (w, t = team) => (await ok(w('GET', `/teams/${t}/motions`))).motions;
  const motion = {
    text: 'THW ban zoos',
    info: 'Zoos keep animals for show and research.',
    category: 'environment',
    level: 'novice',
    format: 'BP',
    source: 'WUDC 2025, Round 3',
  };

  /* ---------- adding ---------- */
  // The coach and admins add; pupils may not, and outsiders do not see the team at all
  await no(s[0]('POST', '/motions', { ...motion, teams: [team] }));
  await no(other('POST', '/motions', { ...motion, teams: [team] }), 404);
  await no(other('GET', `/teams/${team}/motions`), 404);
  await no(coach('POST', '/motions', { ...motion, teams: [] }), 400);
  await no(coach('POST', '/motions', { ...motion, teams: [team, elsewhere] }), 404);
  // Checks: the text is needed, codes come from the lists, and the info slide and source have a longest length
  await no(coach('POST', '/motions', { ...motion, text: '  ', teams: [team] }), 400);
  await no(coach('POST', '/motions', { ...motion, text: 'x'.repeat(1001), teams: [team] }), 400);
  await no(coach('POST', '/motions', { ...motion, info: 'x'.repeat(3001), teams: [team] }), 400);
  await no(coach('POST', '/motions', { ...motion, source: 'x'.repeat(201), teams: [team] }), 400);
  await no(coach('POST', '/motions', { ...motion, category: 'cooking', teams: [team] }), 400);
  await no(coach('POST', '/motions', { ...motion, level: 'expert', teams: [team] }), 400);
  await no(coach('POST', '/motions', { ...motion, format: 'bp', teams: [team] }), 400);
  assert.equal((await bank(coach)).length, 0, 'nothing was added by a refused request');

  // One motion to a team and a group at once; without details it gets the usual ones
  await ok(coach('POST', '/motions', { ...motion, teams: [team, group] }));
  await ok(admin('POST', '/motions', { text: 'THW abolish homework', teams: [team] }));
  let list = await bank(s[0]);
  assert.deepEqual(
    list.map(m => m.text),
    ['THW abolish homework', 'THW ban zoos'],
    'newest first, and pupils see the bank',
  );
  assert.deepEqual(
    { category: list[0].category, level: list[0].level, format: list[0].format, info: list[0].info },
    { category: 'other', level: 'open', format: 'any', info: '' },
  );
  assert.equal(list[1].info, motion.info);
  assert.equal(list[1].source, motion.source);
  assert.equal((await bank(s[3], group))[0].text, 'THW ban zoos', 'the group got it too');
  const zoo = list[1].id,
    gzoo = (await bank(coach, group))[0].id;

  /* ---------- changing and deleting ---------- */
  await no(s[0]('PATCH', '/motions/' + zoo, { ...motion, text: 'Changed' }));
  await no(other('PATCH', '/motions/' + zoo, { ...motion, text: 'Changed' }), 404);
  await no(coach('PATCH', '/motions/' + zoo, { ...motion, format: 'Chess' }), 400);
  await ok(coach('PATCH', '/motions/' + zoo, { ...motion, text: 'THW close all zoos', level: 'open', format: 'WSDC' }));
  list = await bank(s[1]);
  assert.equal(list[1].text, 'THW close all zoos');
  assert.equal(list[1].format, 'WSDC');
  assert.equal((await bank(coach, group))[0].text, 'THW ban zoos', 'a change is only in that team');
  const homework = list[0].id;
  await no(s[0]('DELETE', '/motions/' + homework));
  await no(other('DELETE', '/motions/' + homework), 404);
  await ok(coach('DELETE', '/motions/' + homework));
  assert.equal((await bank(coach)).length, 1);
  await no(coach('DELETE', '/motions/' + homework), 404);

  /* ---------- importing ---------- */
  const lines = [
    'THW ban zoos',
    '',
    '  THB that art should be free  ',
    'thw  CLOSE all zoos',
    'THB that art should be free',
  ];
  await no(s[0]('POST', '/motions/import', { lines: 'THW x', teams: [team] }));
  await no(coach('POST', '/motions/import', { lines: '\n  \n', teams: [team] }), 400);
  await no(coach('POST', '/motions/import', { teams: [team] }), 400);
  await no(coach('POST', '/motions/import', { lines: 'THW x', category: 'nope', teams: [team] }), 400);
  await no(coach('POST', '/motions/import', { lines: 'x'.repeat(1001), teams: [team] }), 400);
  const many = n => Array.from({ length: n }, (_, i) => `THW motion number ${i}`).join('\n');
  await no(coach('POST', '/motions/import', { lines: many(501), teams: [team] }), 400);
  // Duplicates of the team's motions and of each other are skipped, whatever the capital letters and spaces
  let r = await ok(
    coach('POST', '/motions/import', {
      lines: lines.join('\r\n'),
      category: 'culture',
      level: 'intermediate',
      format: 'AP',
      source: 'Club night',
      teams: [team, group],
    }),
  );
  assert.deepEqual({ added: r.added, skipped: r.skipped }, { added: 4, skipped: 4 });
  list = await bank(coach);
  assert.deepEqual(
    list.map(m => m.text),
    ['THB that art should be free', 'THW ban zoos', 'THW close all zoos'],
  );
  assert.deepEqual(
    [list[0].category, list[0].level, list[0].format, list[0].source],
    ['culture', 'intermediate', 'AP', 'Club night'],
  );
  assert.deepEqual(
    (await bank(coach, group)).map(m => m.text),
    ['thw  CLOSE all zoos', 'THB that art should be free', 'THW ban zoos'],
  );
  // At most 2000 motions in a team; an import that would go over adds nothing
  r = await ok(coach('POST', '/motions/import', { lines: many(500), teams: [team] }));
  assert.equal(r.added, 500);
  const db = new DatabaseSync(path.join(dir, 'tracker.db'));
  db.exec('PRAGMA busy_timeout = 5000');
  const fill = db.prepare('INSERT INTO motions (team_id, text, created) VALUES (?, ?, 1)');
  for (let i = 0; i < 1497; i++) fill.run(team, 'Filler ' + i);
  assert.equal((await bank(coach)).length, 2000);
  await no(coach('POST', '/motions', { text: 'One more', teams: [team] }), 400);
  await no(coach('POST', '/motions/import', { lines: 'One more', teams: [team] }), 400);
  r = await ok(coach('POST', '/motions/import', { lines: 'THW ban zoos', teams: [team] }));
  assert.deepEqual({ added: r.added, skipped: r.skipped }, { added: 0, skipped: 1 }, 'only duplicates: nothing to add');
  await no(coach('POST', '/motions', { text: 'Two teams', teams: [group, team] }), 400);
  assert.equal((await bank(coach, group)).length, 3, 'a full team stops the whole request');
  db.exec("DELETE FROM motions WHERE text LIKE 'Filler %' OR text LIKE 'THW motion number %'");

  /* ---------- practised marks ---------- */
  const put = (w, m, who, date) => w('PUT', `/motions/${m}/practised/${who.me.id}`, { date });
  await ok(put(s[0], zoo, s[0], '2026-03-01'));
  await no(put(s[0], zoo, s[1], '2026-03-01'));
  await ok(put(coach, zoo, s[1], '2026-03-02'));
  await ok(put(admin, zoo, s[2], '2026-03-03'));
  await no(put(coach, zoo, s[0], 'yesterday'), 400);
  await no(put(coach, zoo, s[0], '2999-01-01'), 400);
  await no(put(coach, zoo, s[3], '2026-03-01'), 404); // not in this team
  await no(put(other, zoo, s[7], '2026-03-01'), 404);
  await ok(put(s[2], zoo, s[2], null));
  const m = (await bank(s[1])).find(x => x.id === zoo);
  assert.deepEqual(m.practised, { [s[0].me.id]: '2026-03-01', [s[1].me.id]: '2026-03-02' }, 'teammates see each other');
  await ok(put(s[0], zoo, s[0], '2026-03-04')); // a new date replaces the old one
  assert.equal((await bank(s[1])).find(x => x.id === zoo).practised[s[0].me.id], '2026-03-04');

  // In a group, a student sees only their own marks; the coach sees everyone's
  const [g1, g2] = [s[3], s[4]];
  await ok(put(g1, gzoo, g1, '2026-03-01'));
  await ok(put(g2, gzoo, g2, '2026-03-01'));
  await no(put(g1, gzoo, g2, null));
  assert.deepEqual((await bank(g1, group)).find(x => x.id === gzoo).practised, { [g1.me.id]: '2026-03-01' });
  assert.deepEqual(Object.keys((await bank(coach, group)).find(x => x.id === gzoo).practised).length, 2);

  // A pupil who leaves the team takes their marks out of the list; they come back with them
  await ok(coach('PATCH', '/teams/' + team, { name: 'Trio', emails: [s[0].me.email, s[2].me.email] }));
  assert.deepEqual(Object.keys((await bank(coach)).find(x => x.id === zoo).practised).map(Number), [s[0].me.id]);
  await no(s[1]('GET', `/teams/${team}/motions`), 404);
  await ok(coach('PATCH', '/teams/' + team, { name: 'Trio', emails: emails(3) }));
  assert.equal((await bank(coach)).find(x => x.id === zoo).practised[s[1].me.id], '2026-03-02');

  /* ---------- deleting ---------- */
  await ok(coach('DELETE', '/motions/' + zoo));
  assert.equal(db.prepare('SELECT count(*) n FROM motion_practice WHERE motion_id = ?').get(zoo).n, 0, 'its marks go');
  await ok(coach('DELETE', '/teams/' + group));
  assert.equal(db.prepare('SELECT count(*) n FROM motions WHERE team_id = ?').get(group).n, 0, 'a team takes its bank');
  assert.equal(db.prepare('SELECT count(*) n FROM motion_practice WHERE motion_id = ?').get(gzoo).n, 0);
  assert.equal(
    db.prepare('SELECT count(*) n FROM motions WHERE team_id = ?').get(team).n,
    2,
    'other teams keep theirs',
  );
  db.close();
});
