'use strict';
// Signing in with Google, with a stand-in for Google's token server
const { ROOT, settingsFor, startSite } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { once } = require('node:events');
const http = require('node:http');

// The address of the site is part of its settings here, so its port has to be known before it starts
async function freePort() {
  const s = http.createServer().listen(0, '127.0.0.1');
  await once(s, 'listening');
  const { port } = s.address();
  await new Promise(yes => s.close(yes));
  return port;
}

test('Google sign-in', async t => {
  // A stand-in for Google's token server. claims is what Google would say about the person.
  let claims, sent;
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
    .listen(0, '127.0.0.1');
  t.after(() => google.close());
  await once(google, 'listening');
  const root = `http://127.0.0.1:${await freePort()}`;
  const site = await startSite(t, {
    PORT: new URL(root).port,
    GOOGLE_CLIENT_ID: 'cid',
    GOOGLE_CLIENT_SECRET: 'sec',
    BASE_URL: root,
    GOOGLE_TOKEN_URL: `http://127.0.0.1:${google.address().port}/`,
  });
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
  const { out } = await site.createAdmin('root@x.org'),
    temp = /Temporary password: (\S+)/.exec(out)[1];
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
});

test('Google sign-in is off unless it is set up completely, and only with https (http:// only on this computer)', () => {
  const google = more => {
    const code = "const c = require('./lib/config'); console.log(JSON.stringify([c.google.on, c.problems]))",
      env = settingsFor('unused', { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret', ...more });
    return JSON.parse(spawnSync(process.execPath, ['-e', code], { cwd: ROOT, env }).stdout);
  };
  for (const more of [
    { BASE_URL: 'http://debate.example.com' },
    { BASE_URL: 'https://x.org', GOOGLE_CLIENT_SECRET: '' },
  ]) {
    const [on, problems] = google(more);
    assert.equal(on, false, JSON.stringify(more));
    assert.match(problems[0], /Google sign-in is off/);
  }
  assert.deepEqual(google({ BASE_URL: 'http://localhost:3000/' }), [true, []]);
  assert.deepEqual(google({ BASE_URL: 'https://debate.example.com' }), [true, []]);
  assert.match(google({ BASE_URL: 'debate.example.com' })[1][0], /BASE_URL is ignored. It must be a whole address/);
  assert.deepEqual(
    google({ GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' }),
    [false, []],
    'and says nothing when nobody wants it',
  );
});
