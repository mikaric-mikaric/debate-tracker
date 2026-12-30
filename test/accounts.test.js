'use strict';
// Accounts: signing up, in and out, limits on guessing, and the first admin
const { sharedSite, startSite, tempDir, removeDir, ok, no } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

const site = sharedSite();

test('signing up', async () => {
  const anyone = site.client(),
    join = more =>
      anyone('POST', '/signup', {
        name: 'Evil',
        email: 'evil@x.org',
        password: 'long-password-1',
        role: 'coach',
        ...more,
      });
  await no(join({ role: 'admin' }), 400);
  await no(join({ email: 'nope' }), 400);
  await no(join({ password: 'short' }), 400);
  await no(join({ name: ' ' }), 400);
  assert.equal((await site.signUp('nc', 'coach')).me.role, 'coach');
  const r = await no(join({ email: 'NC@X.org' }), 400);
  assert.equal(r.error, 'An account with that email already exists.');
});

test('accounts on a site without email, and the limits on guessing', async () => {
  const anyone = site.client();
  let r = await no(anyone('POST', '/forgot', { email: 'sam@x.org' }), 400);
  assert.match(r.error, /^This site cannot send email/);
  const sam = await site.signUp('sam', 'speaker');
  r = await no(sam('POST', '/me/confirm'), 400);
  assert.equal(r.error, 'This site cannot send email to you.');
  assert.deepEqual(await ok(anyone('GET', '/config')).then(x => [x.google, x.mail]), [false, false]);

  // Signing out ends the session on the server, so a copy of the cookie stops working too
  const copy = site.client();
  copy.use(sam.cookie());
  await ok(copy('GET', '/me'));
  r = await ok(sam('POST', '/logout'));
  assert.match(r.headers.get('set-cookie'), /^sid=; .*Max-Age=0/);
  await no(copy('GET', '/me'), 401);
  await ok(site.client()('POST', '/logout'), 'also when not signed in');

  // Changing the password: the current one is needed, the new one must differ, and wrong guesses are limited
  const c = site.client();
  await ok(c('POST', '/login', { email: 'sam@x.org', password: sam.password }));
  r = await no(c('POST', '/password', { current: sam.password, next: sam.password }), 400);
  assert.equal(r.error, 'Choose a password different from the current one.');
  for (let i = 0; i < 10; i++) {
    r = await no(c('POST', '/password', { current: 'wrong', next: 'long-password-x' }), 400);
    assert.equal(r.error, 'The current password is wrong.');
  }
  r = await no(c('POST', '/password', { current: sam.password, next: 'long-password-x' }), 429, 'even the right one');
  await ok(c('GET', '/me'), 'still signed in');
  await ok(site.client()('POST', '/login', { email: 'sam@x.org', password: sam.password }), 'and nothing changed');
});

test('sign-ups: 60 from one network in 15 minutes, and refused ones count too', async t => {
  const other = await startSite(t),
    anyone = other.client();
  await other.signUp('sam', 'speaker');
  const join = () =>
    anyone('POST', '/signup', { name: 'Again', email: 'sam@x.org', password: 'long-password-1', role: 'speaker' });
  for (let i = 0; i < 59; i++) assert.equal((await join()).status, 400);
  const r = await no(join(), 429);
  assert.match(r.error, /^Too many new accounts from this network/);
});

test('an admin made from the settings, and visitor addresses behind other web servers', async t => {
  const dir = tempDir('first');
  t.after(() => removeDir(dir));
  let s;
  const start = async more => (s = await startSite(t, more, dir));
  const login = (password, headers = {}, email = 'boss@x.org') =>
    s
      .client()('POST', '/login', { email, password }, headers)
      .then(r => r.status);

  for (const v of [
    { ADMIN_EMAIL: 'no', ADMIN_PASSWORD: 'long-password-1' },
    { ADMIN_EMAIL: 'boss@x.org', ADMIN_PASSWORD: 'short' },
    { ADMIN_EMAIL: 'boss@x.org', ADMIN_PASSWORD: 'x'.repeat(201) },
  ]) {
    await start(v);
    await s.heard(/No admin was created/);
    await s.stop();
  }
  const pw = 'x'.repeat(200);
  await start({ ADMIN_EMAIL: 'Boss@x.org', ADMIN_PASSWORD: pw, TRUST_PROXY: '1' });
  await s.heard(/Created admin boss@x\.org/);
  assert.equal(await login(pw), 200);
  // The limit on wrong passwords counts the address that the web server saw, not what the visitor claims
  const from = (...a) => ({ 'X-Forwarded-For': a.join(', ') });
  for (let i = 0; i < 10; i++) assert.equal(await login('wrong', from('9.9.9.' + i, '1.1.1.1')), 401);
  assert.equal(await login(pw, from('1.1.1.1')), 429);
  assert.equal(await login(pw, from('1.1.1.1', '2.2.2.2')), 200);
  await s.stop();
  await start({ ADMIN_EMAIL: 'other@x.org', ADMIN_PASSWORD: pw, TRUST_PROXY: '2' });
  for (let i = 0; i < 10; i++) assert.equal(await login('wrong', from('8.8.8.8', '1.1.1.1', '7.7.7.' + i)), 401);
  assert.equal(await login(pw, from('1.1.1.1', '7.7.7.7')), 429);
  assert.equal(await login(pw, from('3.3.3.3', '7.7.7.7')), 200);
  assert.equal(await login(pw, from('7.7.7.7')), 200);
  assert.equal(await login(pw, {}, 'other@x.org'), 401, 'no second admin');

  // create-admin.js says what it did with the name
  const command = (...args) => s.createAdmin(...args);
  assert.match((await command('boss@x.org', 'New Name')).out, /name was not changed. It is still "Admin"/);
  assert.doesNotMatch((await command('boss@x.org')).out, /name was not/);
  assert.equal((await command('third@x.org', 'x'.repeat(101))).code, 1);
  assert.match((await command('third@x.org', 'Third')).out, /Created admin/);
});

test('an IPv6 block counts as one address for the limits on tries', () => {
  process.env.DATA_DIR = site.dir; // the module opens a database
  const { ipOf } = require('../lib/accounts/sessions'),
    of = a => ipOf({ headers: {}, socket: { remoteAddress: a } });
  assert.equal(of('2001:db8:1:2:3:4:5:6'), '2001:db8:1:2::/64');
  assert.equal(of('2001:db8:1:2::99'), '2001:db8:1:2::/64');
  assert.equal(of('2001:DB8:0001:0002:ffff::1'), '2001:db8:1:2::/64');
  assert.equal(of('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(of('fe80::1%eth0'), 'fe80:0:0:0::/64');
  assert.equal(of('::ffff:192.0.2.7'), '::ffff:192.0.2.7', 'IPv4 written as IPv6 stays one address');
  assert.equal(of('192.0.2.7'), '192.0.2.7');
});

test('a new account has not seen the tutorial, and what it has seen never goes back', async () => {
  const seen = async c => (await ok(c('GET', '/me'))).user.tutorial,
    tell = (c, much) => ok(c('PUT', '/me/tutorial', { seen: much }));
  const own = await site.signUp('tutorial-own', 'speaker'),
    made = await site.make('tutorial-made', 'coach'); // by an admin
  assert.equal(await seen(own), 0);
  assert.equal(await seen(made), 0);
  await tell(own, 1);
  assert.equal(await seen(own), 1);
  await tell(own, 2);
  await tell(own, 1); // started again from the profile
  assert.equal(await seen(own), 2);
  await tell(own, 'x');
  assert.equal(await seen(own), 2);
  assert.equal(await seen(made), 0, 'only their own');
  await no(site.client()('PUT', '/me/tutorial', { seen: 2 }), 401);
  // Admin lists do not say it
  const { users } = await ok((await site.admin())('GET', '/admin'));
  assert.ok(users.length > 1 && users.every(u => !('tutorial' in u)));
});

test('which lists of the Training tab are unfolded is kept on the account', async () => {
  const a = await site.signUp('folder', 'speaker');
  const open = async () => (await ok(a('GET', '/me'))).user.openLists;
  assert.deepEqual(await open(), [], 'both start folded');
  await ok(a('PUT', '/me/lists', { list: 'debates', open: true }));
  await ok(a('PUT', '/me/lists', { list: 'materials', open: true }));
  await ok(a('PUT', '/me/lists', { list: 'debates', open: false }));
  assert.deepEqual(await open(), ['materials']);
  for (const body of [{ list: 'skills', open: true }, { list: 'debates' }, {}])
    await no(a('PUT', '/me/lists', body), 400);
  await no(site.client()('PUT', '/me/lists', { list: 'debates', open: true }), 401);
});
