'use strict';
// The emails the app sends: password resets, confirmations, reminders and feedback. A stand-in mail server gets them.
const { command, startSite, until, ok, no } = require('./helpers');
const { mailServer, via } = require('./stand-ins/mail-server');
const test = require('node:test');
const assert = require('node:assert/strict');

test('email, due dates and feedback', async test => {
  const m = await mailServer({ auth: 'PLAIN LOGIN', pieces: true }),
    { inbox } = m;
  test.after(m.close);
  const site = await startSite(test, via(m, { BASE_URL: 'https://debate.example.com/' })),
    db = site.db();
  // Waits for the nth email
  const next = async n => {
    await until(() => inbox.length >= n, `Email ${n}`);
    assert.equal(inbox.length, n);
    return inbox.at(-1);
  };
  const token = m => /https:\/\/debate\.example\.com\/#(?:reset|confirm)-([\w-]+)/.exec(m.text)[1];
  // Confirming
  const a = await site.signUp('ana', 'speaker'),
    first = await next(1);
  assert.equal(first.to, 'ana@x.org');
  assert.match(first.subject, /^Confirm/);
  assert.match(first.head, /Debate|=\?UTF-8/);
  const b = await site.signUp('ben', 'speaker');
  const second = await next(2);
  const c = await site.signUp('coach', 'coach');
  await next(3);
  const x = await site.signUp('xen', 'speaker');
  await next(4);
  const team = { name: 'T', email1: 'ana@x.org', email2: 'ben@x.org' };
  const early = await c('POST', '/teams', team);
  assert.equal(early.status, 400);
  assert.match(early.error, /not confirmed/);
  assert.equal((await a('GET', '/me')).user.verified, false);
  await no(a('POST', '/confirm', { token: token(second) + 'x' }), 410);
  await no(
    a('POST', '/reset', { token: token(first), password: 'long-password-2' }),
    410,
    'a confirmation link cannot reset a password',
  );
  await ok(site.client()('POST', '/confirm', { token: token(first) }));
  await no(a('POST', '/confirm', { token: token(first) }), 410);
  assert.equal((await a('GET', '/me')).user.verified, true);
  await ok(a('POST', '/me/confirm')); // already confirmed: no email, which the count below checks
  await ok(b('POST', '/me/confirm'));
  const third = await next(5);
  await no(b('POST', '/confirm', { token: token(second) }), 410);
  await ok(b('POST', '/confirm', { token: token(third) }));
  await ok(x('POST', '/me/confirm'));
  await next(6);
  await ok(x('POST', '/me/confirm'));
  await next(7);
  await ok(x('POST', '/me/confirm'));
  await next(8);
  await no(x('POST', '/me/confirm'), 429);
  const t = (await ok(c('POST', '/teams', team))).id;

  // Resetting a password
  const any = site.client();
  await ok(any('POST', '/forgot', { email: 'nobody@x.org' }));
  await ok(any('POST', '/forgot', { email: 'ANA@x.org' }));
  const reset = await next(9);
  assert.equal(reset.to, 'ana@x.org');
  await no(any('POST', '/reset', { token: token(reset), password: 'short' }), 400);
  assert.ok(
    !JSON.stringify(db.prepare('SELECT * FROM email_links').all()).includes(token(reset)),
    'the link is not readable in the database',
  );
  await ok(any('POST', '/reset', { token: token(reset), password: 'long-password-2' }));
  await no(a('GET', '/me'), 401);
  await no(any('POST', '/reset', { token: token(reset), password: 'long-password-3' }), 410);
  await no(site.client()('POST', '/login', { email: 'ana@x.org', password: 'long-password-1' }), 401);
  await ok(a('POST', '/login', { email: 'ana@x.org', password: 'long-password-2' }));
  await ok(any('POST', '/forgot', { email: 'ben@x.org' }));
  const old = await next(10);
  db.prepare('UPDATE email_links SET expires = 1').run();
  await no(any('POST', '/reset', { token: token(old), password: 'long-password-3' }), 410);

  // Due dates and reminders
  const day = n => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  };
  const item = (motion, due) =>
    c('POST', '/items', { kind: 'debate', link: 'youtu.be/a', motion, comment: '', due, teams: [t] });
  await no(item('bad', '2026-02-30'), 400);
  for (const [m, d] of [
    ['Tomorrow š', day(1)],
    ['Later', day(5)],
    ['Past', day(-2)],
    ['No date', ''],
  ])
    await ok(item(m, d));
  await ok(a('PUT', '/me/language', { lang: 'sr-Cyrl' }));
  assert.equal((await a('GET', '/me')).user.lang, 'sr-Cyrl');
  const list = (await a('GET', '/teams/' + t)).debates,
    id = list.find(i => i.motion.startsWith('Tomorrow')).id;
  assert.equal(list.find(i => i.motion === 'Later').due, day(5));
  await no(a('PATCH', '/items/' + id, { link: 'youtu.be/a', motion: 'm', due: day(9) }), 403);
  const remind = async (code = 0, more = {}) => {
    const r = await command({ ...site.env, ...more }, 'remind.js');
    assert.equal(r.code, code, 'exit code');
    return r.out.trim();
  };
  await ok(b('PUT', '/me/reminders', { on: false }));
  m.o.rcpt = '550 no such person';
  assert.equal(await remind(1), '0 reminder emails sent.', 'and the cron job counts as failed');
  m.o.rcpt = ''; // a failed one is tried again
  assert.equal(await remind(), '1 reminder email sent.');
  const r = await next(11);
  assert.equal(r.to, 'ana@x.org');
  assert.match(r.text, /Здраво, ana,[^]*Tomorrow š\n {2}Рок је сутра, T/);
  assert.match(r.subject, /^Рок је сутра, Debate tracker$/);
  assert.doesNotMatch(r.text, /Later|Past|No date/);
  assert.equal(await remind(), '0 reminder emails sent.', 'once only');
  await ok(b('PUT', '/me/reminders', { on: true }));
  await ok(b('PUT', `/items/${id}/done/${b.id}`, { date: day(0) }));
  assert.equal(await remind(), '0 reminder emails sent.', 'not for finished items');
  // Reminders stop before the hourly limit, so other emails still have room. The rest go out at the next check.
  await ok(item('Both of you', day(1)));
  const had = inbox.length;
  assert.equal(await remind(1, { SMTP_MAX_PER_HOUR: '2' }), '1 reminder email sent.');
  await next(had + 1);
  assert.equal(await remind(0, { SMTP_MAX_PER_HOUR: '2' }), '1 reminder email sent.');
  await next(had + 2);
  assert.notEqual(inbox.at(-1).to, inbox.at(-2).to);
  for (const m of inbox) for (const l of m.head.split('\r\n')) assert.ok(l.length <= 78, l);

  // Changing the password ends an older reset link
  await ok(b('POST', '/forgot', { email: 'ben@x.org' }));
  const unused = await next(had + 3);
  await ok(b('POST', '/password', { current: 'long-password-1', next: 'long-password-9' }));
  await no(any('POST', '/reset', { token: token(unused), password: 'long-password-3' }), 410);

  // Feedback
  const sp = Number(
      db
        .prepare("INSERT INTO speeches (user_id, uploaded, status, seconds, transcript) VALUES (?, ?, 'done', 60, ?)")
        .run(a.id, Date.now(), 'First part.\n\nSecond part.').lastInsertRowid,
    ),
    url = `/speeches/${sp}/comments`;
  await ok(c('POST', url, { text: 'Good start', paragraph: 1 }));
  await ok(b('POST', url, { text: 'Nice' }));
  await no(x('POST', url, { text: 'Hi' }), 404);
  await no(c('POST', url, { text: 'x', paragraph: 2 }), 400);
  await no(c('POST', url, { text: 'x', paragraph: '__proto__' }), 400);
  await no(c('POST', url, { text: ' ' }), 400);
  let s = await a('GET', '/speeches/' + sp);
  assert.deepEqual(
    s.notes.map(n => [n.name, n.paragraph, n.quote, n.text]),
    [
      ['coach', 1, 'Second part.', 'Good start'],
      ['ben', null, '', 'Nice'],
    ],
  );
  const n = s.notes[0].id,
    rev = s.rev;
  await no(a('PATCH', '/comments/' + n, { text: 'changed' }), 403);
  await no(a('DELETE', '/comments/' + n), 403);
  await no(x('DELETE', '/comments/' + n), 404);
  await new Promise(z => setTimeout(z, 5));
  await ok(c('PATCH', '/comments/' + n, { text: 'Better' }));
  s = (await a('GET', `/teams/${t}/speeches`)).speeches[0];
  assert.equal(s.comments, 2);
  assert.notEqual(s.rev, rev);
  await ok(c('DELETE', '/comments/' + n));
  assert.equal((await a('GET', '/speeches/' + sp)).notes.length, 1);
  await no(c('POST', '/admin/mail'), 403);
});

test('email headers and lines', () => {
  const { header, lines } = require('../lib/mail/smtp'),
    { EMAIL } = require('../lib/config');
  for (const s of ['', 'Short', 'Подсетник: '.repeat(20), 'a🎤'.repeat(50), 'x'.repeat(300)]) {
    const parts = header(s).split('\r\n ');
    for (const p of parts) {
      assert.ok(p.length <= 75, p);
      assert.match(p, /^=\?UTF-8\?B\?[\w+/]*=*\?=$/);
    }
    assert.equal(parts.map(p => Buffer.from(p.slice(10, -2), 'base64').toString()).join(''), s);
  }
  assert.doesNotMatch(header('a\r\nBcc: b@x.org'), /Bcc/);
  assert.equal(lines('x'.repeat(152)), 'x'.repeat(76) + '\r\n' + 'x'.repeat(76));
  assert.equal(lines('abc'), 'abc');
  assert.equal(lines(''), '');
  for (const e of ['a@b.co', 'a.b+c@mail.x.org', 'ана@пример.срб']) assert.ok(EMAIL.test(e), e);
  for (const e of ['a@b..c', 'a@.b', 'a@b.', 'a@b', 'a b@c.d', 'a@b@c.d']) assert.ok(!EMAIL.test(e), e);
});
