'use strict';
// Deleting your own account, an admin giving a team to another coach, and the order of the tabs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-goodbye-')),
  PORT = 12900 + (process.pid % 1000), // each test file has its own range, as they run at the same time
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
  return async (method, url, data, headers = {}) => {
    const r = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', cookie, ...headers },
      body: method === 'GET' ? undefined : Buffer.isBuffer(data) ? data : JSON.stringify(data || {}),
    });
    const k = r.headers.get('set-cookie');
    if (k) cookie = k.split(';')[0];
    return { status: r.status, ...(await r.json()) };
  };
};
async function signIn(username, temp) {
  const c = client(),
    next = 'long-password-' + username;
  assert.equal((await c('POST', '/login', { email: username + '@x.org', password: temp })).status, 200);
  assert.equal((await c('POST', '/password', { current: temp, next })).status, 200);
  c.me = (await c('GET', '/me')).user;
  c.pw = next;
  return c;
}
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
const count = (sql, ...a) => {
  const db = new DatabaseSync(path.join(dir, 'tracker.db'));
  try {
    return db.prepare(sql).get(...a).n;
  } finally {
    db.close();
  }
};

test('deleting your own account, and giving a team to another coach', async () => {
  const out = execFileSync(process.execPath, ['create-admin.js', 'boss@x.org', 'Boss'], { cwd: __dirname, env });
  const admin = await signIn('boss', /password: (\S+)/.exec(out.toString())[1]);
  const make = async (username, role) => {
    const r = await ok(admin('POST', '/admin/users', { email: username + '@x.org', name: username, role }));
    return signIn(username, r.password);
  };
  const [cara, dino, ana, ben, cvet] = await Promise.all([
    make('cara', 'coach'),
    make('dino', 'coach'),
    make('ana', 'speaker'),
    make('ben', 'speaker'),
    make('cvet', 'speaker'),
  ]);
  const team = async (name, coach, speakers) =>
    (await ok(admin('POST', '/admin/teams', { name, coach: coach.me.id, speakers: speakers.map(s => s.me.id) }))).id;
  const t1 = await team('One', cara, [ana, ben]),
    t2 = await team('Two', cara, [cvet]),
    t3 = await team('Three', dino, [ana]);
  // Cara's debate and file in team One, both shared on her page; a debate in team Two
  await ok(
    cara('POST', '/items', {
      teams: [t1],
      kind: 'debate',
      link: 'https://youtu.be/abcdefghijk',
      motion: 'THW v',
      share: 'public',
    }),
  );
  await ok(
    cara('POST', '/items', { teams: [t2], kind: 'debate', link: 'https://youtu.be/abcdefghijl', motion: 'THW w' }),
  );
  const f = await ok(
    cara('POST', '/ref-files?name=case.md', Buffer.from('# Case\n'), { 'Content-Type': 'application/octet-stream' }),
  );
  await ok(cara('POST', '/references', { file: f.id, teams: [t1], title: 'Case', share: 'public' }));
  await ok(ana('POST', `/teams/${t1}/plans`, { name: 'Open', start: '2027-03-01' }));
  // A file that Ana adds goes with her account; one that Ben adds stays
  const own = async (who, name) => {
    const file = await ok(
      who('POST', '/ref-files?name=' + name, Buffer.from('mine\n'), { 'Content-Type': 'application/octet-stream' }),
    );
    await ok(who('POST', '/references', { file: file.id, teams: [t1], title: name }));
    return file.id;
  };
  const [anas, bens] = [await own(ana, 'ana.txt'), await own(ben, 'ben.txt')];

  /* ---------- a speaker deletes their account ---------- */
  assert.equal((await no(ana('DELETE', '/me', { password: 'wrong-password-1' }), 400)).error, 'The password is wrong.');
  await no(ana('DELETE', '/me', {}), 400, 'no password');
  await ok(ana('DELETE', '/me', { password: ana.pw }));
  await no(ana('GET', '/me'), 401, 'signed out');
  await no(client()('POST', '/login', { email: 'ana@x.org', password: ana.pw }), 401, 'the account is gone');
  assert.equal(count('SELECT count(*) n FROM plans WHERE user_id = ?', ana.me.id), 0);
  assert.equal(count('SELECT count(*) n FROM ref_files WHERE id = ?', anas), 0, 'the file itself is gone at once');
  assert.deepEqual(
    (await ok(ben('GET', `/teams/${t1}/references`))).refs.map(r => r.title),
    ['ben.txt', 'Case'],
  );
  // Team Three had nobody else, so it went; team One goes on with Ben, and keeps its debate
  await no(admin('GET', '/teams/' + t3), 404);
  const one = await ok(ben('GET', '/teams/' + t1));
  assert.deepEqual(
    one.speakers.map(s => s.name),
    ['ben'],
  );
  assert.equal(one.debates.length, 1);

  /* ---------- the admin gives team One to Dino ---------- */
  const caraKey = (await ok(cara('GET', '/me'))).user.library;
  await no(cara('PATCH', '/admin/teams/' + t1, { name: 'One', coach: dino.me.id, speakers: [ben.me.id] }), 403);
  await ok(admin('PATCH', '/admin/teams/' + t1, { name: 'One', coach: dino.me.id, speakers: [ben.me.id, cvet.me.id] }));
  const moved = await ok(dino('GET', '/teams/' + t1));
  assert.equal(moved.coach.id, dino.me.id);
  assert.equal(moved.debates.length, 1, 'the debate stays with the team');
  assert.equal((await ok(dino('GET', `/teams/${t1}/references`))).refs.length, 2, 'and the files');
  await no(cara('GET', '/teams/' + t1), 404, 'the old coach no longer sees it');
  // What was shared moves to Dino's page, which gets its link now
  const dinoKey = (await ok(dino('GET', '/me'))).user.library;
  assert.ok(dinoKey);
  const page = await ok(client()('GET', '/public/library/' + dinoKey));
  assert.equal(page.debates.length + page.refs.length, 2);
  const old = await ok(client()('GET', '/public/library/' + caraKey));
  assert.equal(old.debates.length + old.refs.length, 0);

  /* ---------- a coach deletes their account ---------- */
  await ok(cara('DELETE', '/me', { password: cara.pw }));
  await no(admin('GET', '/teams/' + t2), 404, 'her team goes');
  assert.equal(count('SELECT count(*) n FROM items WHERE team_id = ?', t2), 0);
  // Her pupil Cvet keeps the account; team One, now Dino's, keeps her file
  assert.equal((await ok(cvet('GET', '/me'))).teams.length, 1);
  assert.equal((await ok(dino('GET', `/teams/${t1}/references`))).refs.length, 2);
  assert.equal(count('SELECT count(*) n FROM ref_files WHERE id = ?', f.id), 1);

  /* ---------- an admin deletes a speaker who is in no team ---------- */
  await no(admin('DELETE', '/admin/users/' + ben.me.id), 400, 'still in a team');
  await ok(admin('PATCH', '/admin/teams/' + t1, { name: 'One', coach: dino.me.id, speakers: [cvet.me.id] }));
  const left = (await ok(cvet('GET', `/teams/${t1}/references`))).refs.find(r => r.by);
  assert.equal(left.by.name, 'ben', 'the file of a former speaker stays, with their name');
  await ok(admin('DELETE', '/admin/users/' + ben.me.id));
  assert.equal(count('SELECT count(*) n FROM ref_files WHERE id = ?', bens), 0);

  /* ---------- the last admin ---------- */
  const r = await no(admin('DELETE', '/me', { password: admin.pw }), 400);
  assert.equal(r.error, 'You are the only admin. Make someone else an admin first.');
  assert.equal((await ok(admin('GET', '/me'))).user.id, admin.me.id);
  // With a second admin, it works
  await make('boss2', 'admin');
  await ok(admin('DELETE', '/me', { password: admin.pw }));
});

test('the admin sets the order of the tabs for everyone', async () => {
  const out = execFileSync(process.execPath, ['create-admin.js', 'tabs@x.org', 'Tabs'], { cwd: __dirname, env });
  const admin = await signIn('tabs', /password: (\S+)/.exec(out.toString())[1]);
  const start = (await ok(client()('GET', '/config'))).tabs;
  assert.deepEqual(start, ['training', 'speeches', 'record', 'calendar', 'motions', 'timer', 'references']);
  const order = ['timer', 'training', 'motions', 'speeches', 'record', 'calendar', 'references'];
  assert.deepEqual((await ok(admin('PUT', '/admin/tabs', { tabs: order }))).tabs, order);
  assert.deepEqual((await ok(client()('GET', '/config'))).tabs, order);
  assert.deepEqual((await ok(admin('GET', '/admin'))).tabs, order);
  await no(admin('PUT', '/admin/tabs', { tabs: order.slice(1) }), 400, 'one missing');
  await no(admin('PUT', '/admin/tabs', { tabs: [...order.slice(1), 'timer', 'upload'] }), 400, 'an unknown tab');
  await no(admin('PUT', '/admin/tabs', { tabs: 'timer' }), 400);
  const r = await ok(admin('POST', '/admin/users', { email: 'tc@x.org', name: 'tc', role: 'coach' }));
  const coach = await signIn('tc', r.password);
  await no(coach('PUT', '/admin/tabs', { tabs: order }), 403);
});
