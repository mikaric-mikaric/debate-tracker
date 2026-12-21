'use strict';
// Password resets, confirmations, reminders, due dates and feedback, with a stand-in mail server.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  net = require('node:net');
const { DatabaseSync } = require('node:sqlite');

const decode = raw => {
  const [head, body] = raw.split(/\r\n\r\n/);
  return {
    to: /To: <(.*)>/.exec(head)[1],
    head,
    subject: Buffer.from(
      [
        ...head
          .split('Subject: ')[1]
          .split('\r\nDate')[0]
          .matchAll(/\?B\?(.*?)\?=/g),
      ]
        .map(m => Buffer.from(m[1], 'base64').toString())
        .join(''),
    ).toString(),
    text: Buffer.from(body, 'base64').toString(),
  };
};
test('email, due dates and feedback', async () => {
  const inbox = [];
  let refuse = false;
  const smtp = net.createServer(s => {
    let buf = '',
      data = false,
      auth = false;
    const say = t => s.write(t + '\r\n');
    say('220-hello');
    say('220 ready');
    s.on('error', () => {}).on('data', d => {
      buf += d;
      for (;;) {
        if (data) {
          const i = buf.indexOf('\r\n.\r\n');
          if (i < 0) return;
          inbox.push(decode(buf.slice(0, i)));
          buf = buf.slice(i + 5);
          data = false;
          say('250 ok');
          continue;
        }
        const i = buf.indexOf('\r\n');
        if (i < 0) return;
        const l = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (/^EHLO/.test(l)) {
          s.write('250-test\r\n250-AUTH PL');
          setTimeout(() => say('AIN LOGIN\r\n250 SIZE'), 5);
        } // an answer can arrive in pieces
        else if (/^AUTH/.test(l)) {
          auth = Buffer.from(l.split(' ')[2], 'base64').toString() === '\0box@x.org\0päss';
          say(auth ? '235 ok' : '535 wrong password');
        } else if (/^RCPT/.test(l)) say(refuse || !auth ? '550 no such person' : '250 ok');
        else if (l === 'DATA') {
          data = true;
          say('354 go');
        } else if (l === 'QUIT') {
          say('221 bye');
          s.end();
        } else say('250 ok');
      }
    });
  });
  await new Promise(r => smtp.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-m-')),
    PORT = 7900 + (process.pid % 1000);
  const env = {
    ...process.env,
    PORT,
    HOST: '127.0.0.1',
    DATA_DIR: dir,
    BACKUP: 'off',
    DIRECTORY: 'off',
    TRANSCRIBE: 'off',
    BASE_URL: 'https://debate.example.com/',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: smtp.address().port,
    SMTP_USER: 'box@x.org',
    SMTP_PASS: 'päss',
  };
  const server = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise(r => server.stdout.once('data', r));
  const db = new DatabaseSync(path.join(dir, 'tracker.db'));
  const client = () => {
    let cookie = '';
    return async (method, url, body) => {
      const r = await fetch(`http://127.0.0.1:${PORT}/api${url}`, {
        method,
        headers: { 'Content-Type': 'application/json', cookie },
        body: body && JSON.stringify(body),
      });
      cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie;
      return { status: r.status, ...(await r.json()) };
    };
  };
  const join = async (name, role) => {
    const c = client();
    await c('POST', '/signup', { name, email: name + '@x.org', role, password: 'long-password-1' });
    c.id = (await c('GET', '/me')).user.id;
    return c;
  };
  const next = async n => {
    for (let i = 0; i < 100 && inbox.length < n; i++) await new Promise(r => setTimeout(r, 20));
    assert.equal(inbox.length, n);
    return inbox.at(-1);
  };
  const token = m => /https:\/\/debate\.example\.com\/#(?:reset|confirm)-([\w-]+)/.exec(m.text)[1],
    no = async (p, s) => assert.equal((await p).status, s),
    ok = async p => {
      const r = await p;
      assert.equal(r.status, 200, r.error);
      return r;
    };
  try {
    // Confirming
    const a = await join('ana', 'speaker'),
      first = await next(1);
    assert.equal(first.to, 'ana@x.org');
    assert.match(first.subject, /^Confirm/);
    assert.match(first.head, /Debate|=\?UTF-8/);
    const b = await join('ben', 'speaker');
    const second = await next(2);
    const c = await join('coach', 'coach');
    await next(3);
    const x = await join('xen', 'speaker');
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
    await ok(client()('POST', '/confirm', { token: token(first) }));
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
    const any = client();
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
    await no(client()('POST', '/login', { email: 'ana@x.org', password: 'long-password-1' }), 401);
    await ok(a('POST', '/login', { email: 'ana@x.org', password: 'long-password-2' }));
    await ok(any('POST', '/forgot', { email: 'ben@x.org' }));
    const old = await next(10);
    db.prepare('UPDATE email_links SET expires = 1').run();
    await no(any('POST', '/reset', { token: token(old), password: 'long-password-3' }), 410);

    // Due dates and reminders
    const day = n => {
      const d = new Date();
      d.setDate(d.getDate() + n);
      return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join(
        '-',
      );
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
    const remind = (more, code = 0) =>
      new Promise(yes =>
        execFile(process.execPath, ['remind.js'], { cwd: __dirname, env: { ...env, ...more } }, (e, out) => {
          assert.equal(e?.code ?? 0, code, 'exit code');
          yes(out.trim());
        }),
      );
    await ok(b('PUT', '/me/reminders', { on: false }));
    refuse = true;
    assert.equal(await remind({}, 1), '0 reminder emails sent.', 'and the cron job counts as failed');
    refuse = false; // a failed one is tried again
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
    assert.equal(await remind({ SMTP_MAX_PER_HOUR: '2' }, 1), '1 reminder email sent.');
    await next(had + 1);
    assert.equal(await remind({ SMTP_MAX_PER_HOUR: '2' }), '1 reminder email sent.');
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
  } finally {
    server.kill();
    smtp.close();
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('email headers and lines', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-h-'));
  process.env.DATA_DIR = dir;
  const { header, lines } = require('./mail'),
    { EMAIL } = require('./db');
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
