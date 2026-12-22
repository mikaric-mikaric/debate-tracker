'use strict';
// Run with: npm test. Uses a temporary database, never your real one.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');

// Each test file has its own range of ports, as they run at the same time. This one also uses 4900 to 5899 for
// the servers that single tests start: always inside that range, so they never meet test-directory.js at 5900.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-')),
  PORT = 3900 + (process.pid % 1000),
  extra = n => 4900 + ((process.pid + n) % 1000),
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
      body: method === 'GET' ? undefined : JSON.stringify(data || {}),
    });
    const c = r.headers.get('set-cookie');
    if (c) cookie = c.split(';')[0];
    if (/octet-stream/.test(r.headers.get('content-type')))
      return { status: r.status, headers: r.headers, file: Buffer.from(await r.arrayBuffer()) }; // a download
    return { status: r.status, ...(await r.json()) };
  };
};
async function signIn(username, temp) {
  const c = client(),
    next = 'long-password-' + username;
  assert.equal((await c('POST', '/login', { email: username + '@x.org', password: temp })).status, 200);
  assert.equal((await c('GET', '/teams/1')).status, 403, 'blocked until the password is changed');
  assert.equal((await c('POST', '/password', { current: temp, next })).status, 200);
  c.me = (await c('GET', '/me')).user;
  return c;
}

test('roles and teams', async () => {
  const out = execFileSync(process.execPath, ['create-admin.js', 'boss@x.org', 'Boss'], {
    cwd: __dirname,
    env,
  }).toString();
  const admin = await signIn('boss', /password: (\S+)/.exec(out)[1]);
  const make = async (username, role) => {
    const r = await admin('POST', '/admin/users', { email: username + '@x.org', name: username.toUpperCase(), role });
    assert.equal(r.status, 200);
    return signIn(username, r.password);
  };
  const [c1, c2, a, b, x] = [
    await make('c1', 'coach'),
    await make('c2', 'coach'),
    await make('aa', 'speaker'),
    await make('bb', 'speaker'),
    await make('xx', 'speaker'),
  ];
  const team = (name, coach, s1, s2) =>
    admin('POST', '/admin/teams', { name, coach: coach.me.id, speaker1: s1.me.id, speaker2: s2.me.id });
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
    };

  // Teams need one coach and two different speakers; people can be in several
  await no(team('Bad', a, b, x), 400);
  await no(team('Bad', c1, a, a), 400);
  await no(team('Bad', c1, a, c2), 400);
  const t1 = (await ok(team('One', c1, a, b))).id,
    t2 = (await ok(team('Two', c2, a, x))).id,
    t3 = (await ok(team('Three', c1, b, x))).id;
  assert.equal((await a('GET', '/me')).teams.length, 2);
  assert.equal((await c1('GET', '/me')).teams.length, 2);

  // Other teams stay hidden
  await no(b('GET', '/teams/' + t2), 404);
  await no(c1('GET', '/teams/' + t2), 404);
  await no(client()('GET', '/teams/' + t1), 401);

  // Only the team's coach and admins change the lists
  const deb = { kind: 'debate', link: 'youtu.be/abc', motion: 'THW', comment: '' };
  await no(a('POST', '/items', { ...deb, teams: [t1] }));
  await no(a('POST', '/skills', { name: 'S', teams: [t1] }));
  await no(c1('POST', '/items', { ...deb, teams: [t1, t2] }), 404);
  await no(c1('POST', '/items', { ...deb, link: 'example.com', teams: [t1] }), 400);
  await no(c1('POST', '/items', { kind: 'material', link: 'javascript:alert(1)', teams: [t1] }), 400);
  await ok(c1('POST', '/items', { ...deb, teams: [t1, t3] }));
  await ok(c1('POST', '/items', { kind: 'material', link: 'example.com', teams: [t1] }));
  await ok(c1('POST', '/skills', { name: 'Rebuttal', teams: [t1] }));
  let v = await ok(a('GET', '/teams/' + t1));
  assert.equal(v.coach.name, 'C1');
  assert.deepEqual(
    v.speakers.map(s => s.name),
    ['AA', 'BB'],
  );
  assert.equal(v.manage, false);
  const it = v.debates[0].id,
    sk = v.skills[0].id,
    done = (w, u) => w('PUT', `/items/${it}/done/${u.me.id}`, { date: '2026-01-02' }),
    lvl = (w, u) => w('PUT', `/skills/${sk}/levels/${u.me.id}`, { level: 3, note: 'n' });
  await no(a('PATCH', '/items/' + it, deb));
  await no(a('DELETE', '/items/' + it));
  await no(a('DELETE', '/skills/' + sk));
  await no(c2('DELETE', '/items/' + it), 404);

  // Checkboxes: own, or coach for either speaker. Levels: own, or admin
  await ok(done(a, a));
  await no(done(a, b));
  await ok(done(c1, b));
  await no(done(x, x), 404);
  await no(done(c1, x), 404);
  await ok(lvl(a, a));
  await no(lvl(a, b));
  await no(lvl(c1, a));
  await ok(lvl(admin, b));
  v = await ok(b('GET', '/teams/' + t1));
  assert.deepEqual(v.debates[0].done, { [a.me.id]: '2026-01-02', [b.me.id]: '2026-01-02' });
  assert.equal(v.skills[0].levels[a.me.id].level, 3);
  assert.deepEqual((await b('GET', '/teams/' + t3)).debates[0].done, {}, 'progress is separate in each team');

  // Control panel is for admins
  for (const c of [a, c1]) {
    await no(c('GET', '/admin'));
    await no(c('POST', '/admin/teams', {}));
    await no(c('POST', `/admin/users/${admin.me.id}/reset`));
  }
  await no(admin('DELETE', '/admin/users/' + a.me.id), 400);
  await no(admin('PATCH', '/admin/users/' + a.me.id, { name: 'A', email: 'aa@x.org', role: 'coach' }), 400);
  await no(admin('PATCH', '/admin/users/' + admin.me.id, { name: 'B', email: 'boss@x.org', role: 'coach' }), 400);

  // Requests from other sites are refused; a reset signs the person out; wrong passwords are limited
  await no(a('POST', '/logout', {}, { 'sec-fetch-site': 'cross-site' }));
  await no(a('POST', '/logout', {}, { 'Content-Type': 'text/plain' }));
  await ok(admin('POST', `/admin/users/${b.me.id}/reset`));
  await no(b('GET', '/me'), 401);
  const s = await Promise.all(
    Array.from({ length: 12 }, () => client()('POST', '/login', { email: 'aa@x.org', password: 'wrong' })),
  );
  assert.equal(s.filter(r => r.status === 429).length, 2);

  // Moving a speaker out removes access at once
  // Admins may name a speaker by email instead of choosing from the list; only speaker accounts count
  await no(
    admin('PATCH', '/admin/teams/' + t1, { name: 'One', coach: c2.me.id, speaker1: 'nobody@x.org', speaker2: b.me.id }),
    400,
  );
  await no(
    admin('PATCH', '/admin/teams/' + t1, { name: 'One', coach: c2.me.id, speaker1: c1.me.email, speaker2: b.me.id }),
    400,
  );
  await no(
    admin('PATCH', '/admin/teams/' + t1, { name: 'One', coach: c2.me.id, speaker1: 'not an email', speaker2: b.me.id }),
    400,
  );
  await ok(
    admin('PATCH', '/admin/teams/' + t1, {
      name: 'One',
      coach: c2.me.id,
      speaker1: x.me.email.toUpperCase(),
      speaker2: b.me.id,
    }),
  );
  assert.deepEqual(
    (await admin('GET', '/admin')).teams.find(t => t.id === t1).speakers.map(s => s.id),
    [x.me.id, b.me.id],
  );
  await ok(
    admin('PATCH', '/admin/teams/' + t1, { name: 'One', coach: c2.me.id, speaker1: x.me.id, speaker2: b.me.id }),
  );
  await no(a('GET', '/teams/' + t1), 404);
  await no(c1('DELETE', '/items/' + it), 404);
  await ok(c2('DELETE', '/items/' + it));
  await ok(admin('DELETE', '/admin/teams/' + t2));
  await ok(admin('DELETE', '/admin/users/' + a.me.id));

  // Sign-up
  const join = async (name, role, extra) => {
    const c = client(),
      r = await c('POST', '/signup', { name, email: name + '@x.org', password: 'long-password-1', role, ...extra });
    c.status = r.status;
    if (r.status === 200) c.me = (await c('GET', '/me')).user;
    return c;
  };
  assert.equal((await join('evil', 'admin')).status, 400);
  assert.equal((await join('evil', 'coach', { email: 'nope' })).status, 400);
  assert.equal((await join('evil', 'coach', { password: 'short' })).status, 400);
  const nc = await join('nc', 'coach'),
    p1 = await join('p1', 'speaker'),
    p2 = await join('p2', 'speaker');
  assert.equal(nc.me.role, 'coach');
  assert.equal((await join('p1', 'speaker', { email: 'P1@X.org' })).status, 400, 'email already used');

  // Coaches form their own teams
  const form = (w, name, e1, e2) => w('POST', '/teams', { name, email1: e1 + '@x.org', email2: e2 + '@x.org' });
  await no(form(p1, 'T', 'p1', 'p2'));
  await no(form(nc, 'T', 'p1', 'nobody'), 400);
  await no(form(nc, 'T', 'p1', 'c1'), 400);
  await no(form(nc, 'T', 'p1', 'p1'), 400);
  const nt = (await ok(form(nc, 'One', 'P1', 'p2'))).id; // another coach may already use that name
  await no(form(nc, 'one', 'p1', 'p2'), 400);
  v = await ok(p1('GET', '/teams/' + nt));
  assert.equal(v.coach.name, 'nc');
  assert.equal(v.speakers[1].email, undefined, 'speakers do not see emails');
  assert.equal((await ok(nc('GET', '/teams/' + nt))).speakers[1].email, 'p2@x.org');
  const change = w => w('PATCH', '/teams/' + nt, { name: 'New', email1: 'p1@x.org', email2: 'xx@x.org' });
  await no(change(p1));
  await no(change(c1), 404);
  await ok(change(nc));
  await no(p2('GET', '/teams/' + nt), 404);
  await no(p1('DELETE', '/teams/' + nt));
  await no(c1('DELETE', '/teams/' + nt), 404);
  await ok(nc('DELETE', '/teams/' + nt));

  // Default skills: only admins set them. A new team gets its own copy, in their order; later changes do not reach it.
  const defaults = async () => (await ok(admin('GET', '/admin'))).skills;
  const names = async id => (await ok(admin('GET', '/teams/' + id))).skills.map(k => k.name);
  for (const w of [nc, p1]) {
    await no(w('POST', '/admin/skills', { name: 'X' }));
    await no(w('GET', '/admin'));
  }
  assert.deepEqual(await defaults(), []);
  for (const name of ['Rebuttal', 'Weighing', 'Structure']) await ok(admin('POST', '/admin/skills', { name }));
  await no(admin('POST', '/admin/skills', { name: 'weighing' }), 400);
  await no(admin('POST', '/admin/skills', { name: '' }), 400);
  await no(admin('POST', '/admin/skills', { name: 'x'.repeat(201) }), 400);
  const [r, w, st] = await defaults();
  await ok(admin('POST', `/admin/skills/${st.id}/move`, { by: -1 }));
  await ok(admin('POST', `/admin/skills/${r.id}/move`, { by: -1 }), 'already first');
  await no(admin('POST', `/admin/skills/${r.id}/move`, { by: 2 }), 400);
  await no(admin('POST', '/admin/skills/999/move', { by: 1 }), 404);
  assert.deepEqual(
    (await defaults()).map(d => d.name),
    ['Rebuttal', 'Structure', 'Weighing'],
  );
  const fresh = (await ok(form(nc, 'Fresh', 'p1', 'p2'))).id;
  assert.deepEqual(await names(fresh), ['Rebuttal', 'Structure', 'Weighing'], "a coach's new team");
  await ok(admin('PATCH', '/admin/skills/' + w.id, { name: 'Weighing and impact' }));
  await no(admin('PATCH', '/admin/skills/' + w.id, { name: 'REBUTTAL' }), 400);
  await ok(admin('PATCH', '/admin/skills/' + w.id, { name: 'Weighing and impact' }), 'its own name again');
  await ok(admin('DELETE', '/admin/skills/' + r.id));
  await no(admin('DELETE', '/admin/skills/' + r.id), 404);
  assert.deepEqual(await names(fresh), ['Rebuttal', 'Structure', 'Weighing'], 'existing teams keep what they have');
  const byAdmin = (
    await ok(
      admin('POST', '/admin/teams', { name: 'Fresh 2', coach: nc.me.id, speaker1: p1.me.id, speaker2: p2.me.id }),
    )
  ).id;
  assert.deepEqual(
    await names(byAdmin),
    ['Structure', 'Weighing and impact'],
    "an admin's new team gets the current list",
  );
  await ok(nc('PATCH', '/teams/' + fresh, { name: 'Fresh 3', email1: 'p1@x.org', email2: 'p2@x.org' }));
  assert.equal((await names(fresh)).length, 3, 'editing a team adds nothing');
  await ok(nc('DELETE', '/skills/' + (await ok(nc('GET', '/teams/' + fresh))).skills[0].id));
  assert.equal((await names(fresh)).length, 2, 'the coach changes their own copy');

  // Only admins download a backup: a complete copy of the database, with nothing left behind on the server
  await no(nc('GET', '/admin/backup'));
  await no(p1('GET', '/admin/backup'));
  await no(client()('GET', '/admin/backup'), 401);
  const copy = await admin('GET', '/admin/backup');
  assert.equal(copy.status, 200);
  assert.match(copy.headers.get('content-disposition'), /^attachment; filename="tracker-\d{4}-\d\d-\d\d-\d{4}\.db"$/);
  const file = path.join(dir, 'downloaded.db');
  fs.writeFileSync(file, copy.file);
  const { DatabaseSync } = require('node:sqlite'),
    d = new DatabaseSync(file, { readOnly: true });
  assert.ok(d.prepare("SELECT 1 x FROM users WHERE username = 'nc@x.org'").get());
  d.close();
  for (let i = 0; i < 40 && fs.readdirSync(path.join(dir, 'backups')).length; i++)
    await new Promise(r => setTimeout(r, 25)); // the server deletes it just after the last byte
  assert.deepEqual(fs.readdirSync(path.join(dir, 'backups')), []);
});

test('Google sign-in', async () => {
  // A stand-in for Google's token server. claims is what Google would say about the person.
  let claims, sent;
  const http = require('node:http'),
    port = extra(1),
    dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-g-'));
  const google = http
    .createServer((q, r) => {
      let b = '';
      q.on('data', c => (b += c)).on('end', () => {
        sent = new URLSearchParams(b);
        if (claims.refuse) {
          r.statusCode = 400;
          return r.end(JSON.stringify({ error: 'invalid_grant', error_description: 'Bad code' }));
        }
        r.end(JSON.stringify({ id_token: 'x.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.x' }));
      });
    })
    .listen(port, '127.0.0.1');
  const P = extra(0),
    root = `http://127.0.0.1:${P}`;
  const s = spawn(process.execPath, ['server.js'], {
    cwd: __dirname,
    env: {
      ...env,
      PORT: P,
      DATA_DIR: dir2,
      GOOGLE_CLIENT_ID: 'cid',
      GOOGLE_CLIENT_SECRET: 'sec',
      BASE_URL: root,
      GOOGLE_TOKEN_URL: `http://127.0.0.1:${port}/`,
    },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  await new Promise(r => s.stdout.once('data', r));
  try {
    const browser = () => {
      const jar = {};
      const go = async (method, url, data) => {
        const r = await fetch(root + url, {
          method,
          redirect: 'manual',
          headers: {
            'Content-Type': 'application/json',
            cookie: Object.entries(jar)
              .map(c => c.join('='))
              .join('; '),
          },
          body: data && JSON.stringify(data),
        });
        for (const c of r.headers.getSetCookie()) {
          const [, k, v] = /^(\w+)=([^;]*)/.exec(c);
          if (v) jar[k] = v;
          else delete jar[k];
        }
        return { status: r.status, to: r.headers.get('location'), ...(url.startsWith('/api') ? await r.json() : {}) };
      };
      go.google = async (c, change = {}, start = '/auth/google') => {
        const u = new URL((await go('GET', start)).to).searchParams;
        claims = {
          iss: 'https://accounts.google.com',
          aud: 'cid',
          exp: Date.now() / 1000 + 60,
          nonce: u.get('nonce'),
          sub: 's1',
          email: 'G@gmail.com',
          email_verified: true,
          name: 'Gee',
          ...c,
        };
        return (
          await go('GET', `/auth/google/callback?code=abc&state=${change.state || u.get('state')}${change.more || ''}`)
        ).to;
      };
      return go;
    };
    const g = browser();
    for (const c of [
      { aud: 'other' },
      { iss: 'https://evil.example' },
      { exp: 1 },
      { nonce: 'old' },
      { email_verified: false },
      { sub: '' },
      { email: 'not-an-address' },
      { refuse: true },
    ])
      assert.equal(await g.google(c), '/#google-failed', JSON.stringify(c));
    assert.equal(await g.google({}, { state: 'forged' }), '/#google-failed');
    assert.equal(
      await browser()('GET', '/auth/google/callback?code=a&state=undefined').then(r => r.to),
      '/#google-failed',
    );
    assert.equal(await g.google({}, { more: '&error=access_denied' }), '/#google-cancelled');
    // New account
    assert.equal(await g.google({}), '/#google');
    assert.equal(sent.get('client_secret'), 'sec');
    assert.ok(sent.get('code_verifier'));
    assert.equal((await g('GET', '/api/google')).existing, false);
    assert.equal((await g('POST', '/api/google', { name: 'Gee', role: 'admin' })).status, 400);
    assert.equal((await g('POST', '/api/google', { name: 'Gee', role: 'coach' })).status, 200);
    const me = (await g('GET', '/api/me')).user;
    assert.equal(me.email, 'g@gmail.com');
    assert.equal(me.hasPassword, false);
    assert.equal((await g('GET', '/api/google')).status, 410, 'works once');
    assert.equal(
      (await browser()('POST', '/api/login', { email: 'g@gmail.com', password: '' })).status,
      401,
      'no password sign-in without a password',
    );
    // Same person later, even after changing their Google email
    const g2 = browser();
    assert.equal(await g2.google({ email: 'new@gmail.com' }), '/');
    assert.equal((await g2('GET', '/api/me')).user.id, me.id);
    // An existing password account is connected only with its password
    const p = browser();
    await p('POST', '/api/signup', { name: 'P', email: 'p@gmail.com', password: 'long-password-1', role: 'speaker' });
    const h = browser();
    assert.equal(await h.google({ sub: 's2', email: 'p@gmail.com' }), '/#google');
    assert.equal((await h('GET', '/api/google')).existing, true);
    assert.equal((await h('POST', '/api/google', { password: 'wrong', name: 'x', role: 'coach' })).status, 401);
    assert.equal((await h('GET', '/api/me')).status, 401);
    assert.equal((await h('POST', '/api/google', { password: 'long-password-1' })).status, 200);
    assert.equal((await h('GET', '/api/me')).user.role, 'speaker');
    assert.equal(await browser().google({ sub: 's2' }), '/');
    // Another Google account with the same email does not take it over, and wrong passwords are limited here too
    const other = browser();
    assert.equal(await other.google({ sub: 's3', email: 'p@gmail.com' }), '/#google');
    const r = await other('POST', '/api/google', { password: 'long-password-1' });
    assert.equal(r.status, 400);
    assert.match(r.error, /^That email is already connected to a different Google account/);
    await browser()('POST', '/api/signup', {
      name: 'Q',
      email: 'q@gmail.com',
      password: 'long-password-1',
      role: 'speaker',
    });
    const guess = browser();
    assert.equal(await guess.google({ sub: 's4', email: 'q@gmail.com' }), '/#google');
    for (let i = 0; i < 10; i++)
      assert.equal((await guess('POST', '/api/google', { password: 'wrong' + i })).status, 401);
    assert.equal((await guess('POST', '/api/google', { password: 'long-password-1' })).status, 429);
    // An admin's reset disconnects Google. The person can connect it again with the new password.
    const made = execFileSync(process.execPath, ['create-admin.js', 'root@x.org'], {
        cwd: __dirname,
        env: { ...env, DATA_DIR: dir2 },
        stdio: ['ignore', 'pipe', 'ignore'],
      }).toString(),
      temp = /Temporary password: (\S+)/.exec(made)[1];
    const boss = browser();
    await boss('POST', '/api/login', { email: 'root@x.org', password: temp });
    await boss('POST', '/api/password', { current: temp, next: 'long-password-9' });
    const row = async () => (await boss('GET', '/api/admin')).users.find(u => u.email === 'p@gmail.com'),
      who = await row();
    assert.equal(who.google, true);
    const fresh = (await boss('POST', `/api/admin/users/${who.id}/reset`)).password;
    assert.equal((await row()).google, false);
    assert.equal((await h('GET', '/api/me')).status, 401);
    const k = browser();
    assert.equal(await k.google({ sub: 's2', email: 'p@gmail.com' }), '/#google');
    assert.equal((await k('GET', '/api/me')).status, 401);
    assert.equal((await k('POST', '/api/google', { password: 'long-password-1' })).status, 401);
    assert.equal((await k('POST', '/api/google', { password: fresh })).status, 200);
    assert.equal((await row()).google, true);

    // The profile page: a Google-only account sets a first password before it may disconnect Google
    assert.equal((await g('DELETE', '/api/me/google')).status, 400);
    assert.equal((await g('POST', '/api/password', { next: 'short' })).status, 400);
    assert.equal((await g('POST', '/api/password', { next: 'long-password-5' })).status, 200);
    assert.equal((await g('GET', '/api/me')).user.hasPassword, true);
    assert.equal(
      (await g('POST', '/api/password', { next: 'long-password-6' })).status,
      400,
      'once there is a password, the current one is needed',
    );
    assert.equal((await g('DELETE', '/api/me/google')).status, 200);
    assert.equal((await g('GET', '/api/me')).user.google, false);
    assert.equal(await browser().google({}), '/#google', 'Google no longer signs in to it');
    // Connecting from the profile: only a Google account with the same email, and not one used by another account
    assert.equal((await browser()('GET', '/auth/google/link')).to, '/', 'needs a signed-in person');
    assert.equal(
      await g.google({ sub: 's9', email: 'other@gmail.com' }, {}, '/auth/google/link'),
      '/#google-other-email',
    );
    assert.equal(
      await g.google({ sub: 's9', email: 'g@gmail.com', email_verified: false }, {}, '/auth/google/link'),
      '/#google-other-email',
    );
    assert.equal(await g.google({ sub: 's2', email: 'G@gmail.com' }, {}, '/auth/google/link'), '/#google-taken');
    assert.equal(await g.google({}, { more: '&error=access_denied' }, '/auth/google/link'), '/#profile');
    assert.equal(await g.google({}, { state: 'forged' }, '/auth/google/link'), '/#google-failed');
    assert.equal(await g.google({ sub: 's1', email: 'G@gmail.com' }, {}, '/auth/google/link'), '/#google-connected');
    assert.equal((await g('GET', '/api/me')).user.google, true);
    assert.equal(await browser().google({ sub: 's1' }), '/', 'Google signs in again');
    // Someone who is deleted while connecting Google gets nothing
    const d = browser();
    await d('POST', '/api/signup', { name: 'D', email: 'd@gmail.com', password: 'long-password-1', role: 'speaker' });
    const gone = (await d('GET', '/api/me')).user.id,
      st = new URL((await d('GET', '/auth/google/link')).to).searchParams;
    assert.equal((await boss('DELETE', '/api/admin/users/' + gone)).status, 200);
    claims = { ...claims, nonce: st.get('nonce'), sub: 's7', email: 'd@gmail.com' };
    assert.equal((await d('GET', `/auth/google/callback?code=abc&state=${st.get('state')}`)).to, '/');
    assert.ok(!(await boss('GET', '/api/admin')).users.some(u => u.email === 'd@gmail.com'));
    // Changing one's own name
    assert.equal((await g('PUT', '/api/me/name', { name: '' })).status, 400);
    assert.equal((await g('PUT', '/api/me/name', { name: 'x'.repeat(101) })).status, 400);
    assert.equal((await g('PUT', '/api/me/name', { name: '  Gina Gee  ' })).status, 200);
    assert.equal((await g('GET', '/api/me')).user.name, 'Gina Gee');
    assert.equal((await browser()('PUT', '/api/me/name', { name: 'X' })).status, 401);
  } finally {
    s.kill();
    google.close();
    fs.rmSync(dir2, { recursive: true, force: true });
  }
  assert.equal((await client()('GET', '/config')).google, false, 'off unless it is set up');
});

test('first admin, visitor addresses, page files and create-admin', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-f-')),
    P = extra(2),
    root = `http://127.0.0.1:${P}`;
  let s, said;
  const start = async more => {
    said = '';
    s = spawn(process.execPath, ['server.js'], {
      cwd: __dirname,
      env: { ...env, PORT: P, DATA_DIR: d, ...more },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    for (const o of [s.stdout, s.stderr]) o.on('data', x => (said += x));
    await new Promise(r => s.stdout.once('data', r));
  };
  const stop = () =>
      new Promise(r => {
        s.once('exit', r);
        s.kill();
      }),
    heard = async re => {
      for (let i = 0; i < 100 && !re.test(said); i++) await new Promise(r => setTimeout(r, 50));
      assert.match(said, re);
    };
  const login = (password, headers = {}, email = 'boss@x.org') =>
    fetch(root + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ email, password }),
    }).then(r => r.status);
  const command = (...a) =>
    execFileSync(process.execPath, ['create-admin.js', ...a], {
      cwd: __dirname,
      env: { ...env, DATA_DIR: d },
      stdio: ['ignore', 'pipe', 'ignore'],
    }).toString();
  try {
    for (const v of [
      { ADMIN_EMAIL: 'no', ADMIN_PASSWORD: 'long-password-1' },
      { ADMIN_EMAIL: 'boss@x.org', ADMIN_PASSWORD: 'short' },
      { ADMIN_EMAIL: 'boss@x.org', ADMIN_PASSWORD: 'x'.repeat(201) },
    ]) {
      await start(v);
      await heard(/No admin was created/);
      await stop();
    }
    const pw = 'x'.repeat(200);
    await start({ ADMIN_EMAIL: 'Boss@x.org', ADMIN_PASSWORD: pw, TRUST_PROXY: '1' });
    await heard(/Created admin boss@x\.org/);
    assert.equal(await login(pw), 200);
    // The limit on wrong passwords counts the address that the web server saw, not what the visitor claims
    const from = (...a) => ({ 'X-Forwarded-For': a.join(', ') });
    for (let i = 0; i < 10; i++) assert.equal(await login('wrong', from('9.9.9.' + i, '1.1.1.1')), 401);
    assert.equal(await login(pw, from('1.1.1.1')), 429);
    assert.equal(await login(pw, from('1.1.1.1', '2.2.2.2')), 200);
    await stop();
    await start({ ADMIN_EMAIL: 'other@x.org', ADMIN_PASSWORD: pw, TRUST_PROXY: '2' });
    for (let i = 0; i < 10; i++) assert.equal(await login('wrong', from('8.8.8.8', '1.1.1.1', '7.7.7.' + i)), 401);
    assert.equal(await login(pw, from('1.1.1.1', '7.7.7.7')), 429);
    assert.equal(await login(pw, from('3.3.3.3', '7.7.7.7')), 200);
    assert.equal(await login(pw, from('7.7.7.7')), 200);
    assert.equal(await login(pw, {}, 'other@x.org'), 401, 'no second admin');

    // Page files are compressed, and not sent again when unchanged
    const page = (headers, url = '/lang.js') =>
      new Promise((ok, no) =>
        require('node:http')
          .get(root + url, { headers }, r => {
            const b = [];
            r.on('data', x => b.push(x)).on('end', () =>
              ok({ status: r.statusCode, h: r.headers, body: Buffer.concat(b) }),
            );
          })
          .on('error', no),
      );
    const zlib = require('node:zlib'),
      raw = fs.readFileSync(path.join(__dirname, 'public', 'lang.js')),
      plain = await page({}),
      gz = await page({ 'Accept-Encoding': 'gzip, br;q=0' }),
      br = await page({ 'Accept-Encoding': 'gzip, deflate, br' });
    assert.deepEqual(plain.body, raw);
    assert.equal(plain.h['content-encoding'], undefined);
    assert.equal(gz.h['content-encoding'], 'gzip');
    assert.deepEqual(zlib.gunzipSync(gz.body), raw);
    assert.equal(br.h['content-encoding'], 'br');
    assert.deepEqual(zlib.brotliDecompressSync(br.body), raw);
    assert.ok(br.body.length < raw.length / 3);
    const same = await page({ 'If-None-Match': br.h.etag });
    assert.equal(same.status, 304);
    assert.equal(same.body.length, 0);
    assert.equal((await page({ 'If-None-Match': '"other"' })).status, 200);
    assert.equal(
      (await page({ 'Accept-Encoding': 'br' }, '/fonts/archivo-latin.woff2')).h['content-encoding'],
      undefined,
    );
    assert.equal((await page({}, '/')).h['content-type'], 'text/html; charset=utf-8');

    // create-admin.js says what it did with the name
    assert.match(command('boss@x.org', 'New Name'), /name was not changed. It is still "Admin"/);
    assert.doesNotMatch(command('boss@x.org'), /name was not/);
    assert.throws(() => command('third@x.org', 'x'.repeat(101)));
    assert.match(command('third@x.org', 'Third'), /Created admin/);
  } finally {
    s.kill();
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test('privacy policy and terms are public, filled in, and describe only what this site uses', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-l-')),
    P = extra(3),
    root = `http://127.0.0.1:${P}`;
  const s = spawn(process.execPath, ['server.js'], {
    cwd: __dirname,
    env: {
      ...env,
      PORT: P,
      DATA_DIR: d,
      SITE_OWNER: 'Ana <Example>',
      CONTACT_EMAIL: 'help@x.org',
      BASE_URL: 'https://debate.example.com/',
      GOOGLE_CLIENT_ID: 'id',
      GOOGLE_CLIENT_SECRET: 'secret',
    },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  try {
    await new Promise(r => s.stdout.once('data', r));
    const get = async u => {
      const r = await fetch(root + u);
      return { status: r.status, type: r.headers.get('content-type'), text: await r.text() };
    };
    const home = await get('/');
    assert.match(home.text, /href="\/privacy"/);
    assert.match(home.text, /href="\/terms"/);
    const version = require('./package.json').version; // the footer shows it, also in the privacy policy and terms
    assert.ok(
      home.text.includes(`data-a="${version}">Version number: ${version}</p></footer>`),
      'the version is the last line of the footer',
    );
    assert.doesNotMatch(home.text, /\{\{version\}\}/);
    // Scripts and styles are named with a code from their contents, so no cache can serve an old copy after an update
    const code = f =>
      require('node:crypto')
        .createHash('sha256')
        .update(fs.readFileSync(path.join(__dirname, 'public', f)))
        .digest('hex')
        .slice(0, 8);
    for (const f of ['lang.js', 'theme.js', 'style.css']) assert.ok(home.text.includes(`/${f}?v=${code(f)}"`), f);
    assert.doesNotMatch(home.text, /src="\/lang\.js"/);
    assert.equal(
      (await get(`/lang.js?v=${code('lang.js')}`)).text,
      fs.readFileSync(path.join(__dirname, 'public', 'lang.js'), 'utf8'),
    );
    // The page's modules import each other with one code made from all of them, so an update reloads them all together
    const entry = /src="\/js\/main\.js\?v=([0-9a-f]{8})"/.exec(home.text),
      main = await get('/js/main.js?v=' + entry?.[1]);
    assert.ok(entry);
    assert.equal(main.status, 200);
    const mods = fs.readdirSync(path.join(__dirname, 'public', 'js')),
      codes = new Set();
    for (const f of mods) {
      const served = (await get('/js/' + f)).text,
        source = fs.readFileSync(path.join(__dirname, 'public', 'js', f), 'utf8');
      for (const m of served.matchAll(/from '\.\/([\w-]+\.js)\?v=([0-9a-f]{8})'/g)) {
        assert.ok(mods.includes(m[1]), m[1]);
        codes.add(m[2]);
      }
      assert.equal(served.replace(/\?v=[0-9a-f]{8}'/g, "'"), source, f);
    }
    assert.deepEqual(
      [...codes],
      [entry[1]],
      'the page and the modules use the same address for each module, so none runs twice',
    );
    const privacy = await get('/privacy'),
      terms = await get('/terms');
    for (const p of [privacy, terms]) {
      assert.equal(p.status, 200);
      assert.equal(p.type, 'text/html; charset=utf-8');
      assert.ok(p.text.includes(`Version number: ${version}</p></footer>`));
      assert.match(p.text, /\/style\.css\?v=[0-9a-f]{8}"/);
      assert.match(p.text, /Ana &#60;Example&#62;/);
      assert.match(p.text, /mailto:help@x\.org/);
      assert.match(p.text, /debate\.example\.com/);
      assert.doesNotMatch(p.text, /\{\{|<!--if|<!--end/);
    }
    assert.match(privacy.text, /Continue with Google/);
    assert.match(privacy.text, /Limited Use/); // Google is on
    assert.doesNotMatch(privacy.text, /Debate Directory|Speech recordings|reset your password/); // these are off here
    for (const [p, title] of [
      [privacy, 'Политика приватности'],
      [terms, 'Услови коришћења'],
    ]) {
      // English, Serbian in Latin and in Cyrillic, made from the Latin text
      for (const l of ['en', 'sr-Latn', 'sr-Cyrl'])
        assert.equal(p.text.split(`<article class="in doc" lang="${l}">`).length, 2, l);
      assert.match(p.text, new RegExp(`<h1>${title}</h1>`));
      assert.doesNotMatch(p.text, /\[\[|\]\]/);
      assert.equal(p.text.match(/mailto:help@x\.org/g).length, p === privacy ? 9 : 6); // the address stays as written, also in Cyrillic
    }
    assert.match(privacy.text, /Пријава преко Google налога|преко Google налога/);
    assert.match(privacy.text, /Debate tracker на адреси/);
    assert.equal((await get('/privacy.html')).status, 404);
  } finally {
    s.kill();
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test('a version 1.0 database is upgraded without losing data', () => {
  const { DatabaseSync } = require('node:sqlite'),
    d = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-old-'));
  const o = new DatabaseSync(path.join(d, 'tracker.db'));
  o.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, role TEXT NOT NULL, password TEXT NOT NULL, must_change INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE teams (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE COLLATE NOCASE, coach_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT);
    CREATE TABLE skills (id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE, name TEXT NOT NULL);
    INSERT INTO users VALUES (1, 'oldadmin', 'Old', 'admin', 'x', 0); INSERT INTO teams VALUES (5, 'A', 1); INSERT INTO skills VALUES (9, 5, 'S');`);
  o.close();
  for (let i = 0; i < 2; i++)
    assert.match(
      execFileSync(process.execPath, ['create-admin.js', 'oldadmin'], {
        cwd: __dirname,
        env: { ...env, DATA_DIR: d },
      }).toString(),
      /Password reset/,
    );
  const n = new DatabaseSync(path.join(d, 'tracker.db'));
  assert.equal(n.prepare('SELECT t.name FROM skills s JOIN teams t ON t.id = s.team_id').get().name, 'A');
  n.exec("INSERT INTO teams (name, coach_id) VALUES ('A', 1)");
  n.exec('DELETE FROM teams WHERE id = 5');
  assert.equal(n.prepare('SELECT count(*) c FROM skills').get().c, 0, 'links between tables still work');
  n.close();
  fs.rmSync(d, { recursive: true, force: true });
});

test('speeches from version 1.12 move from teams to speakers', () => {
  const { DatabaseSync } = require('node:sqlite'),
    d = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-sp-'));
  const o = new DatabaseSync(path.join(d, 'tracker.db'));
  o.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, role TEXT NOT NULL, password TEXT NOT NULL, must_change INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE teams (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, coach_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT);
    CREATE TABLE speeches (id INTEGER PRIMARY KEY AUTOINCREMENT, team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL, motion TEXT NOT NULL DEFAULT '', position TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('uploading','queued','running','done','failed')), error TEXT NOT NULL DEFAULT '', seconds INTEGER, transcript TEXT NOT NULL DEFAULT '');
    CREATE TABLE comments (id INTEGER PRIMARY KEY AUTOINCREMENT, speech_id INTEGER NOT NULL REFERENCES speeches(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      paragraph INTEGER, quote TEXT NOT NULL DEFAULT '', text TEXT NOT NULL, created INTEGER NOT NULL, changed INTEGER NOT NULL);
    INSERT INTO users VALUES (1, 'c@x.org', 'C', 'coach', 'x', 0), (2, 'a@x.org', 'A', 'speaker', 'x', 0); INSERT INTO teams VALUES (5, 'T', 1);
    INSERT INTO speeches (id, team_id, user_id, date, motion, position, status, transcript) VALUES
      (7, 5, 2, '2026-01-02', 'THW', 'Prime Minister', 'done', 'Hi'), (8, 5, 2, '2026-01-03', '', 'Члан владе', 'done', 'Yo'), (9, 5, 2, '2026-01-04', '', 'Whip-ish', 'done', 'Ok');
    INSERT INTO comments VALUES (1, 7, 1, NULL, '', 'Good', 1, 1);`);
  o.close();
  execFileSync(process.execPath, ['-e', "require('./db')"], { cwd: __dirname, env: { ...env, DATA_DIR: d } });
  const n = new DatabaseSync(path.join(d, 'tracker.db'));
  n.exec('PRAGMA foreign_keys = ON');
  assert.deepEqual(
    n
      .prepare('SELECT id, position, self_note, motion, uploaded FROM speeches ORDER BY id')
      .all()
      .map(r => ({ ...r })),
    [
      { id: 7, position: 'PM', self_note: '', motion: 'THW', uploaded: Date.UTC(2026, 0, 2) },
      { id: 8, position: 'GM', self_note: '', motion: '', uploaded: Date.UTC(2026, 0, 3) },
      { id: 9, position: '', self_note: 'Position: Whip-ish', motion: '', uploaded: Date.UTC(2026, 0, 4) },
    ],
  );
  assert.equal(n.prepare('SELECT count(*) c FROM comments').get().c, 1, 'comments are kept');
  assert.equal(n.prepare('PRAGMA user_version').get().user_version, 10, 'all numbered upgrades ran');
  assert.deepEqual(
    n
      .prepare('SELECT words FROM speeches ORDER BY id')
      .all()
      .map(r => r.words),
    [1, 1, 1],
    'word counts are filled in',
  );
  n.exec('DELETE FROM teams WHERE id = 5');
  assert.equal(n.prepare('SELECT count(*) c FROM speeches').get().c, 3, 'deleting a team keeps the speeches');
  n.exec('DELETE FROM speeches WHERE id = 7');
  assert.equal(n.prepare('SELECT count(*) c FROM comments').get().c, 0, 'comments still go with their speech');
  n.close();
  fs.rmSync(d, { recursive: true, force: true });
});

test('numbered database upgrades run once, and a newer database is refused', () => {
  const { DatabaseSync } = require('node:sqlite'),
    d = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-up-')),
    open = () => new DatabaseSync(path.join(d, 'tracker.db'));
  const load = () =>
    execFileSync(process.execPath, ['-e', "require('./db')"], {
      cwd: __dirname,
      env: { ...env, DATA_DIR: d },
      stdio: 'pipe',
    });
  load(); // a new, empty database gets every step
  let n = open();
  assert.equal(n.prepare('PRAGMA user_version').get().user_version, 10);
  // A database from 1.13.3 has the tables but no step number yet, so step 1 changes nothing and step 2 adds the word counts
  n.exec(`PRAGMA user_version = 0; ALTER TABLE speeches DROP COLUMN words;
    INSERT INTO users (id, username, name, role, password) VALUES (1, 'a@x.org', 'A', 'speaker', 'x');
    INSERT INTO speeches (user_id, uploaded, status, transcript) VALUES (1, 1, 'done', 'Three short words'), (1, 2, 'queued', '')`);
  n.close();
  load();
  load();
  n = open();
  assert.equal(n.prepare('PRAGMA user_version').get().user_version, 10);
  assert.ok(n.prepare("SELECT 1 FROM sqlite_master WHERE name = 'default_skills'").get());
  assert.deepEqual(
    n
      .prepare('SELECT words FROM speeches ORDER BY id')
      .all()
      .map(r => r.words),
    [3, 0],
  );
  // Step 4 (1.16.0): levels from 1 to 5 are doubled, and notes stay. The new table takes levels up to 10, and no more.
  n.exec(`PRAGMA user_version = 3; DROP TABLE skill_levels; DROP TABLE level_changes; DROP TABLE plans;
    CREATE TABLE skill_levels (skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, level INTEGER CHECK (level BETWEEN 1 AND 5), note TEXT NOT NULL DEFAULT '', PRIMARY KEY (skill_id, user_id));
    INSERT INTO users (id, username, name, role, password) VALUES (2, 'c@x.org', 'C', 'coach', 'x'), (3, 'b@x.org', 'B', 'speaker', 'x');
    INSERT INTO teams (id, name, coach_id) VALUES (1, 'T', 2); INSERT INTO skills (id, team_id, name) VALUES (1, 1, 'Rebuttal');
    INSERT INTO skill_levels VALUES (1, 1, 3, 'Keep going'), (1, 3, NULL, 'Only a note')`);
  n.close();
  load();
  load();
  n = open();
  assert.equal(n.prepare('PRAGMA user_version').get().user_version, 10);
  assert.deepEqual(
    n
      .prepare('SELECT user_id, level, note FROM skill_levels ORDER BY user_id')
      .all()
      .map(r => ({ ...r })),
    [
      { user_id: 1, level: 6, note: 'Keep going' },
      { user_id: 3, level: null, note: 'Only a note' },
    ],
  );
  n.exec('UPDATE skill_levels SET level = 10 WHERE user_id = 1');
  assert.throws(() => n.exec('UPDATE skill_levels SET level = 11 WHERE user_id = 1'), /CHECK/);
  assert.ok(
    n.prepare("SELECT 1 FROM sqlite_master WHERE name = 'plans'").get() &&
      n.prepare("SELECT 1 FROM sqlite_master WHERE name = 'level_changes'").get(),
  );
  n.exec('PRAGMA user_version = 99');
  n.close();
  assert.throws(load, e => /newer version/.test(e.stderr.toString()));
  fs.rmSync(d, { recursive: true, force: true });
});
