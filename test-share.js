'use strict';
// Sharing outside the team: speeches with visitors' comments, and a coach's page of shared materials.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-share-')),
  PORT = 11900 + (process.pid % 1000), // each test file has its own range, as they run at the same time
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

test('shared speeches, visitor comments and shared materials', async () => {
  const out = execFileSync(process.execPath, ['create-admin.js', 'boss@x.org', 'Boss'], { cwd: __dirname, env });
  const admin = await signIn('boss', /password: (\S+)/.exec(out.toString())[1]);
  const make = async (username, role) => {
    const r = await admin('POST', '/admin/users', { email: username + '@x.org', name: username.toUpperCase(), role });
    assert.equal(r.status, 200, r.error);
    return signIn(username, r.password);
  };
  const coach = await make('coach', 'coach'),
    ana = await make('ana', 'speaker'),
    ben = await make('ben', 'speaker'),
    out1 = await make('out1', 'speaker'),
    out2 = await make('out2', 'coach'),
    guest = client(),
    guest2 = client();
  const team = (await ok(coach('POST', '/teams', { name: 'T', emails: [ana.me.email, ben.me.email] }))).id;
  const other = (await ok(coach('POST', '/teams', { name: 'U', emails: [ben.me.email] }))).id;

  /* ---------- a speech ---------- */
  const db = new DatabaseSync(path.join(dir, 'tracker.db'));
  db.exec('PRAGMA busy_timeout = 5000');
  const id = Number(
    db
      .prepare(
        `INSERT INTO speeches (user_id, uploaded, status, transcript, words, tournament, round, motion, self_note, coach_note)
        VALUES (?, ?, 'done', ?, 4, 'Belgrade Open', '2', 'THW ban homework', 'my secret note', 'coach only')`,
      )
      .run(ana.me.id, Date.now(), 'First part.\n\nSecond part.').lastInsertRowid,
  );
  const waiting = Number(
    db.prepare("INSERT INTO speeches (user_id, uploaded, status) VALUES (?, ?, 'queued')").run(ana.me.id, Date.now())
      .lastInsertRowid,
  );
  // A speech has its own status field, which would hide the answer's, so it is read as it comes
  const speech = async (w, s) => {
    const r = await w.raw('/speeches/' + s);
    assert.equal(r.status, 200);
    return r.json();
  };
  const share = (w, s, body) => w('PUT', `/speeches/${s}/share`, body);
  const key2 = () => db.prepare('SELECT share_key k FROM speeches WHERE id = ?').get(id).k; // the link as it is now
  await no(share(ben, id, { share: 'public' }), 403, 'a teammate reads but does not share');
  await no(share(coach, id, { share: 'public' }), 403, 'nor does the coach');
  await no(share(out1, id, { share: 'public' }), 404);
  await no(share(ana, id, { share: 'everyone' }), 400);
  await no(share(ana, waiting, { share: 'public' }), 400, 'not before the transcript is there');
  let v = await ok(share(ana, id, { share: 'public', guests: false }));
  assert.equal(v.share, 'public');
  assert.match(v.key, /^[\w-]{24}$/);
  const key = v.key;

  // Anyone with the link reads it: details and transcript, never the notes or the team's comments
  const pub = k => guest('GET', '/public/speeches/' + k);
  v = await ok(pub(key));
  assert.equal(v.transcript, 'First part.\n\nSecond part.');
  assert.equal(v.speaker, 'ANA');
  assert.equal(v.tournament, 'Belgrade Open');
  assert.ok(!JSON.stringify(v).includes('secret') && !JSON.stringify(v).includes('coach only'));
  assert.equal(v.guests, false);
  assert.equal(v.signedIn, false);
  await no(pub('x'.repeat(24)), 404);

  // Visitors comment only when the speaker allows it
  const say = (w, body, k = key) => w('POST', `/public/speeches/${k}/comments`, body);
  await no(say(guest, { name: 'Guest', text: 'Nice' }), 400);
  await ok(share(ana, id, { share: 'public', guests: true }));
  assert.equal((await ok(share(ana, id, { share: 'public', guests: true }))).key, key, 'the link stays the same');
  await no(say(guest, { name: '', text: 'No name' }), 400);
  await no(say(guest, { name: 'x'.repeat(61), text: 'Long name' }), 400);
  await no(say(guest, { name: 'Guest', text: '' }), 400);
  await ok(say(guest, { name: 'Mara (guest)', text: 'Strong second part' }));
  await ok(say(out1, { name: 'ignored', text: 'From a signed-in reader' }));
  v = await ok(pub(key));
  assert.deepEqual(
    v.comments.map(c => [c.name, c.guest, c.can]),
    [
      ['Mara (guest)', true, false],
      ['OUT1', false, false],
    ],
  );
  const mine = (await ok(out1('GET', '/public/speeches/' + key))).comments;
  assert.equal(mine[1].can, true, 'a signed-in visitor can delete their own comment');

  // The team sees the sharing and the visitors' comments with the speech
  v = await speech(ana, id);
  assert.equal(v.share, 'public');
  assert.equal(v.key, key);
  assert.equal(v.visitors.length, 2);
  assert.ok(
    v.visitors.every(c => c.can),
    'the speaker removes any',
  );
  assert.ok(
    (await speech(coach, id)).visitors.every(c => c.can),
    'so does the coach',
  );
  assert.ok(!(await speech(ben, id)).visitors.some(c => c.can), 'a teammate does not');

  // Removing comments
  const [g, o] = v.visitors;
  await no(guest('DELETE', '/visitor-comments/' + g.id), 401);
  await no(out2('DELETE', '/visitor-comments/' + g.id), 404);
  await no(ben('DELETE', '/visitor-comments/' + g.id), 403);
  await ok(out1('DELETE', '/visitor-comments/' + o.id));
  await ok(ana('DELETE', '/visitor-comments/' + g.id));
  assert.equal((await ok(pub(key))).comments.length, 0);

  // Too many comments from one address in a short time: ten, counting the guest's earlier one (both come from this computer)
  for (let i = 0; i < 9; i++) await ok(say(guest2, { name: 'Spam', text: 'Hello ' + i }));
  await no(say(guest2, { name: 'Spam', text: 'One too many' }), 429);

  // Only for people signed in to this site
  await ok(share(ana, id, { share: 'users', guests: true }));
  await no(pub(key), 401);
  await no(say(guest, { name: 'Guest', text: 'Hi' }), 401);
  v = await ok(out2('GET', '/public/speeches/' + key));
  assert.equal(v.signedIn, true);
  assert.equal(v.team, false);
  assert.equal((await ok(ben('GET', '/public/speeches/' + key))).team, true);
  await ok(say(out2, { text: 'Signed in only' }));

  // A new link stops the old one; not sharing stops both
  const fresh = (await ok(share(ana, id, { share: 'public', guests: true, renew: true }))).key;
  assert.notEqual(fresh, key);
  await no(pub(key), 404);
  await ok(pub(fresh));
  await ok(share(ana, id, { share: '' }));
  await no(pub(fresh), 404);
  assert.equal((await speech(ana, id)).key, null);
  await ok(share(admin, id, { share: 'public' }), 'admins can share any speech');

  // Someone who still has to choose a new password counts as not signed in
  const temp = (await ok(admin('POST', '/admin/users', { email: 'half@x.org', name: 'Half', role: 'speaker' })))
      .password,
    half = client();
  await ok(half('POST', '/login', { email: 'half@x.org', password: temp }));
  await ok(share(ana, id, { share: 'users', guests: true }));
  v = await no(half('GET', '/public/speeches/' + key2()), 401);
  assert.equal(v.error, 'Sign in to see this.');
  await no(say(half, { name: 'Half', text: 'Hi' }, key2()), 401);

  // Limits on what visitors write, and on how many comments a speech can have
  const w = await no(say(out2, { text: 'x'.repeat(5001) }, key2()), 400);
  assert.match(w.error, /^Comment is too long/);
  await ok(share(ana, id, { share: 'public', guests: true }));
  const room = 300 - db.prepare('SELECT count(*) n FROM visitor_comments WHERE speech_id = ?').get(id).n,
    fill = db.prepare("INSERT INTO visitor_comments (speech_id, name, text, created) VALUES (?, 'Old', 'Old', 1)");
  for (let i = 0; i < room; i++) fill.run(id);
  const full = await no(say(out2, { text: 'One too many' }, key2()), 400);
  assert.equal(full.error, 'This speech has too many comments.');
  await no(admin('DELETE', '/visitor-comments/999999'), 404);

  // A deleted speech takes its link and its visitors' comments with it
  const last = key2();
  await ok(ana('DELETE', '/speeches/' + id));
  await no(pub(last), 404);
  assert.equal(db.prepare('SELECT count(*) n FROM visitor_comments WHERE speech_id = ?').get(id).n, 0);

  /* ---------- a coach's materials ---------- */
  assert.equal((await ok(coach('GET', '/me'))).user.library, null, 'no page until something is shared');
  const deb = { kind: 'debate', link: 'youtu.be/abc', motion: 'THW share', comment: 'Watch the PM', due: '2099-01-01' };
  await no(coach('POST', '/items', { ...deb, share: 'world', teams: [team] }), 400);
  await ok(coach('POST', '/items', { ...deb, share: 'public', teams: [team, other] }));
  await ok(
    coach('POST', '/items', {
      kind: 'material',
      link: 'example.com/a',
      comment: 'Members only',
      share: 'users',
      teams: [team],
    }),
  );
  await ok(coach('POST', '/items', { kind: 'material', link: 'example.com/b', comment: 'Team only', teams: [team] }));
  const lib = (await ok(coach('GET', '/me'))).user.library;
  assert.match(lib, /^[\w-]{24}$/);
  assert.equal((await ok(ana('GET', '/me'))).user.library, null);
  const page = w => w('GET', '/public/library/' + lib);
  v = await ok(page(guest));
  assert.equal(v.coach, 'COACH');
  assert.deepEqual(
    v.debates.map(d => d.motion),
    ['THW share'],
    'added to two teams, shown once',
  );
  assert.ok(!('due' in v.debates[0]) && !('team_id' in v.debates[0]));
  assert.deepEqual(v.materials, []);
  assert.equal(v.hidden, 1, 'one more for signed-in people');
  v = await ok(page(out1));
  assert.deepEqual(
    v.materials.map(m => m.comment),
    ['Members only'],
  );
  assert.equal(v.hidden, 0);
  await no(guest('GET', '/public/library/' + 'y'.repeat(24)), 404);

  // Sharing an item later, and stopping
  const items = (await ok(coach('GET', '/teams/' + team))).materials;
  const teamOnly = items.find(m => m.comment === 'Team only');
  assert.equal(teamOnly.share, '');
  await ok(
    coach('PATCH', '/items/' + teamOnly.id, { link: teamOnly.link, comment: teamOnly.comment, share: 'public' }),
  );
  assert.equal((await ok(page(guest))).materials.length, 1);
  await ok(coach('PATCH', '/items/' + teamOnly.id, { link: teamOnly.link, comment: teamOnly.comment, share: '' }));
  assert.equal((await ok(page(guest))).materials.length, 0);

  // Reference files: shown from their time, and opened through the page
  const upload = (name, data) =>
    coach('POST', '/ref-files?name=' + encodeURIComponent(name), Buffer.from(data), {
      'Content-Type': 'application/octet-stream',
    });
  const f1 = await ok(upload('Open.md', '# Open\n')),
    f2 = await ok(upload('Later.txt', 'later')),
    f3 = await ok(upload('Private.txt', 'private'));
  await ok(coach('POST', '/references', { file: f1.id, teams: [team, other], share: 'public' }));
  await ok(coach('POST', '/references', { file: f2.id, teams: [team], share: 'public', at: Date.now() + 3600e3 }));
  await ok(coach('POST', '/references', { file: f3.id, teams: [team] }));
  await no(coach('POST', '/references', { file: f3.id, teams: [team], share: 'x' }), 400);
  v = await ok(page(guest));
  assert.deepEqual(
    v.refs.map(r => r.title),
    ['Open'],
  );
  const refs = (await ok(coach('GET', `/teams/${team}/references`))).refs;
  assert.equal(refs.find(r => r.title === 'Open').share, 'public');
  let r = await guest.raw(`/public/library/${lib}/files/${v.refs[0].id}`);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), '# Open\n');
  for (const x of refs.filter(x => x.title !== 'Open'))
    assert.equal((await guest.raw(`/public/library/${lib}/files/${x.id}`)).status, 404);
  r = await guest.raw(`/public/library/${'z'.repeat(24)}/files/${v.refs[0].id}`);
  assert.equal(r.status, 404);
  const later = refs.find(x => x.title === 'Later');
  await ok(coach('PATCH', '/references/' + later.id, { title: 'Later', at: null, share: 'users' }));
  assert.equal((await guest.raw(`/public/library/${lib}/files/${later.id}`)).status, 401);
  assert.equal((await out1.raw(`/public/library/${lib}/files/${later.id}`)).status, 200);
  assert.equal((await ok(page(guest))).hidden, 2);

  // A new link for the page stops the old one
  const next = (await ok(coach('POST', '/me/library'))).library;
  await no(guest('GET', '/public/library/' + lib), 404);
  await ok(guest('GET', '/public/library/' + next));
  await ok(ana('POST', '/me/library'), 'speakers have a shared page for their own files too');
  db.close();
});
