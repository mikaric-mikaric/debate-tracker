'use strict';
// Sending email through a stand-in mail server: signing in, encryption with STARTTLS, a mail server that fails, the
// hourly limit, and reminders. The settings are read once, so each case runs in its own process.
const { settingsFor, command, tempDir, removeDir, startSite, ok, no } = require('./helpers');
const { mailServer, via } = require('./stand-ins/mail-server');
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const dir = tempDir('smtp');
test.after(() => removeDir(dir));

// Sends n emails from a new process and gives what happened to each: "sent" or "failed: <the reason>"
const SEND = `const mail = require('./lib/mail/mail');
(async () => {
  for (let i = 0; i < Number(process.argv[2]); i++)
    await mail.send(process.argv[1], 'Hello', 'Body text').then(() => console.log('sent'), e => console.log('failed: ' + e.message));
})();`;
const send = async (env, { to = 'ana@x.org', n = 1 } = {}) => {
  const { out } = await command(settingsFor(dir, env), '-e', SEND, to, String(n));
  return { said: out.trim().split('\n') };
};
test('signing in to the mail server with AUTH PLAIN, AUTH LOGIN, or not at all', async () => {
  const m = await mailServer({ auth: 'LOGIN' });
  try {
    assert.deepEqual((await send(via(m))).said, ['sent']);
    assert.ok(m.seen.includes('AUTH LOGIN'));
    assert.ok(!m.seen.some(l => l.startsWith('AUTH PLAIN')), 'PLAIN only when the server offers it');
    assert.equal(m.inbox.length, 1);
    assert.match(m.inbox[0].head, /^From: =\?UTF-8\?B\?[\w+/=]+\?= <box@x\.org>$/m);
    assert.match(m.inbox[0].head, /^To: <ana@x\.org>$/m);
    assert.match(m.inbox[0].head, /^Message-ID: <[\w-]+@x\.org>$/m);
    assert.equal(m.inbox[0].text, 'Body text');

    const wrong = await send(via(m, { SMTP_PASS: 'wrong' }));
    assert.deepEqual(wrong.said, ['failed: The mail server answered: 535 wrong password']);
    assert.equal(m.inbox.length, 1);

    m.seen.length = 0;
    m.o.auth = 'PLAIN LOGIN';
    assert.deepEqual((await send(via(m))).said, ['sent']);
    assert.ok(m.seen.some(l => l.startsWith('AUTH PLAIN')) && !m.seen.includes('AUTH LOGIN'));

    m.seen.length = 0;
    assert.deepEqual((await send(via(m, { SMTP_USER: '', MAIL_FROM: 'Club@x.org ' }))).said, ['sent']);
    assert.ok(!m.seen.some(l => l.startsWith('AUTH')), 'no sign-in without SMTP_USER');
    assert.ok(m.seen.includes('MAIL FROM:<Club@x.org>'));
  } finally {
    await m.close();
  }
});

test('when the mail server fails or refuses, the reason is given', async () => {
  const m = await mailServer({ auth: 'PLAIN' });
  try {
    m.o.rcpt = '550 ' + 'no such person '.repeat(40);
    const [said] = (await send(via(m))).said;
    assert.match(said, /^failed: The mail server answered: 550 no such person/);
    assert.ok(said.length < 340, 'a long answer is cut');
    m.o.rcpt = '';

    m.o.closeOn = 'MAIL';
    assert.deepEqual((await send(via(m))).said, ['failed: The mail server closed the connection.']);
    m.o.closeOn = '';

    assert.deepEqual((await send(via(m), { to: 'not an address' })).said, ['failed: That is not an email address.']);
    assert.equal(m.inbox.length, 0);

    // The hourly limit protects the mailbox
    assert.deepEqual((await send(via(m, { SMTP_MAX_PER_HOUR: '2' }), { n: 3 })).said, [
      'sent',
      'sent',
      'failed: Not sent, because 2 emails went out in the last hour.',
    ]);
    assert.equal(m.inbox.length, 2);
  } finally {
    await m.close();
  }
  // Nothing listens there any more
  const [gone] = (await send(via(m))).said;
  assert.match(gone, /^failed: .*ECONNREFUSED/);

  // Not set up: nothing is sent, and a half setup says what is missing
  assert.deepEqual((await send({})).said, ['failed: Email is not set up.']);
  const half = via(m, { BASE_URL: '' });
  assert.deepEqual((await send(half)).said, ['failed: Email is not set up.']);
  const cron = await command(settingsFor(dir, half), 'remind.js');
  assert.equal(cron.code, 1, 'a cron job without email set up counts as failed and says why');
  assert.equal(cron.out.trim(), '0 reminder emails sent.');
  assert.match(cron.err, /Email is not set up, so nothing can be sent/);
  assert.match(cron.err, /Email is off\. It needs SMTP_HOST, MAIL_FROM \(an email address\) and BASE_URL/);
});

// 127.0.0.2 is this computer too, but not one of the addresses that may skip encryption. Linux answers on it.
let openssl = process.platform === 'linux';
try {
  execFileSync('openssl', ['version'], { stdio: 'ignore' });
} catch {
  openssl = false;
}
test(
  'mail to another computer is encrypted with STARTTLS, and the password is never sent without it',
  { skip: !openssl && 'needs Linux and openssl' },
  async () => {
    execFileSync(
      'openssl',
      [
        ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=127.0.0.2'],
        ...['-addext', 'subjectAltName=IP:127.0.0.2', '-keyout', path.join(dir, 'key.pem')],
        ...['-out', path.join(dir, 'cert.pem')],
      ],
      { stdio: 'ignore' },
    );
    const keys = { key: fs.readFileSync(path.join(dir, 'key.pem')), cert: fs.readFileSync(path.join(dir, 'cert.pem')) },
      trust = { NODE_EXTRA_CA_CERTS: path.join(dir, 'cert.pem') };
    const m = await mailServer({ host: '127.0.0.2', auth: 'PLAIN' });
    try {
      assert.deepEqual((await send(via(m))).said, [
        'failed: The mail server does not offer encryption on this port. Use port 465.',
      ]);
      assert.equal(m.seen.length, 1, 'nothing after the greeting');
      assert.match(m.seen[0], /^EHLO /);

      m.seen.length = 0;
      m.o.starttls = 'inject';
      assert.deepEqual((await send(via(m))).said, ['failed: The mail server sent unexpected data.']);
      assert.ok(!m.seen.some(l => /AUTH/.test(l)));

      m.seen.length = 0;
      m.o.starttls = keys;
      assert.deepEqual((await send(via(m, trust))).said, ['sent']);
      assert.deepEqual(
        m.seen.map(l => l.replace(/^((?:\[tls\] )?\w+).*/, '$1')),
        ['EHLO', 'STARTTLS', '[tls] EHLO', '[tls] AUTH', '[tls] MAIL', '[tls] RCPT', '[tls] DATA', '[tls] QUIT'],
      );
      assert.equal(m.inbox.length, 1);

      // A certificate that this computer does not trust stops it before the password
      m.seen.length = 0;
      const [said] = (await send(via(m))).said;
      assert.match(said, /^failed: .*(self[- ]signed|certificate)/i);
      assert.ok(!m.seen.some(l => /AUTH/.test(l)));
      assert.equal(m.inbox.length, 1);
    } finally {
      await m.close();
    }
  },
);

test('reminders: one email per person, for what is due today or tomorrow, in their language', async () => {
  const m = await mailServer({ auth: 'PLAIN' });
  Object.assign(process.env, settingsFor(path.join(dir, 'reminders'), via(m)));
  const { run } = require('../lib/db'),
    { remind } = require('../lib/mail/reminders');
  const day = n => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  };
  const user = (name, { verified = 1, reminders = 1, lang = '' } = {}) =>
    Number(
      run(
        `INSERT INTO users (username, name, role, password, must_change, verified, reminders, lang)
        VALUES (?, ?, ?, 'x', 0, ?, ?, ?)`,
        name + '@x.org',
        name,
        name === 'coach' ? 'coach' : 'speaker',
        verified,
        reminders,
        lang,
      ).lastInsertRowid,
    );
  try {
    const coach = user('coach'),
      ana = user('ana'),
      ben = user('ben', { lang: 'sr-Latn' }),
      unconfirmed = user('new', { verified: 0 }),
      quiet = user('quiet', { reminders: 0 });
    const team = Number(run("INSERT INTO teams (name, coach_id) VALUES ('Club', ?)", coach).lastInsertRowid);
    [ana, ben, unconfirmed, quiet].forEach((u, i) => run('INSERT INTO team_speakers VALUES (?, ?, ?)', team, i + 1, u));
    const item = (kind, link, motion, comment, due) =>
      run(
        'INSERT INTO items (team_id, kind, link, motion, comment, due) VALUES (?, ?, ?, ?, ?, ?)',
        team,
        kind,
        link,
        motion,
        comment,
        due,
      );
    item('debate', 'https://youtu.be/a', 'THW ban\nhomework ' + 'x'.repeat(300), '', day(0));
    item('material', 'https://example.com/read', '', 'Read chapter 2', day(1));
    item('material', 'https://example.com/no-comment', '', '', day(1));
    item('material', 'https://example.com/later', '', 'Not yet', day(2));
    assert.deepEqual(await remind(), { sent: 2, failed: 0 });
    assert.equal(m.inbox.length, 2, 'not to an unconfirmed address, nor to someone who turned them off');
    const to = who => m.inbox.find(x => x.to === who + '@x.org'),
      a = to('ana'),
      b = to('ben');
    assert.equal(a.subject, '3 things due soon on Debate tracker');
    assert.match(
      a.text,
      /^Hi ana,\n\nStill to do:\n\n- THW ban homework x+\n {2}Due today, Club\n {2}https:\/\/youtu\.be\/a/,
    );
    assert.equal(
      a.text.split('\n').find(l => l.startsWith('- THW')).length,
      202,
      'a long motion: one line, 200 characters',
    );
    assert.match(a.text, /- Read chapter 2\n {2}Due tomorrow, Club\n {2}https:\/\/example\.com\/read/);
    assert.match(
      a.text,
      /- https:\/\/example\.com\/no-comment\n {2}Due tomorrow/,
      'a material without a comment shows its link',
    );
    assert.doesNotMatch(a.text, /Not yet/);
    assert.match(a.text, /https:\/\/debate\.example\.com\n/);
    assert.doesNotMatch(b.subject, /due soon on/, 'in their own language');
    assert.deepEqual(await remind(), { sent: 0, failed: 0 }, 'once only');

    // One thing due today has its own subject
    run('DELETE FROM team_speakers WHERE user_id = ?', ben);
    item('debate', 'https://youtu.be/b', 'THW today', '', day(0));
    assert.deepEqual(await remind(), { sent: 1, failed: 0 });
    assert.equal(m.inbox[2].subject, 'Due today on Debate tracker');
  } finally {
    await m.close();
  }
});

test("the admin's test email", async t => {
  const m = await mailServer({ auth: 'PLAIN' });
  t.after(m.close);
  const site = await startSite(t, via(m)),
    admin = await site.admin();
  await ok(admin('POST', '/admin/mail'));
  assert.equal(m.inbox.length, 1);
  assert.equal(m.inbox[0].to, 'boss@x.org');
  assert.match(m.inbox[0].text, /^Email works\./);
  m.o.rcpt = '550 mailbox unavailable';
  const r = await no(admin('POST', '/admin/mail'), 400);
  assert.equal(r.error, 'It did not work. The mail server answered: 550 mailbox unavailable');
});
