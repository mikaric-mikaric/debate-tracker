'use strict';
// Sending email through a stand-in mail server: signing in, encryption with STARTTLS, a mail server that fails, the
// hourly limit, reminders and the admin's test email. mail.js reads its settings once, so each case runs in its own process.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFile, execFileSync } = require('node:child_process');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  net = require('node:net'),
  tls = require('node:tls');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-smtp-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const base = {
  ...process.env,
  DATA_DIR: path.join(dir, 'data'),
  NODE_NO_WARNINGS: '1',
  BACKUP: 'off',
  DIRECTORY: 'off',
  TRANSCRIBE: 'off',
  BASE_URL: 'https://debate.example.com',
  MAIL_FROM: 'box@x.org',
  SMTP_USER: 'box@x.org',
  SMTP_PASS: 'päss',
};
for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_MAX_PER_HOUR', 'NODE_EXTRA_CA_CERTS']) delete base[k];

// A stand-in mail server. o can change while it runs: auth is what it offers ('PLAIN LOGIN', 'LOGIN' or ''),
// starttls is { key, cert } or 'inject', rcpt is its answer to RCPT, and closeOn closes the connection at that command.
// seen lists every command, with [tls] in front of those that came encrypted.
function stand(o = {}) {
  const inbox = [],
    seen = [];
  const sockets = new Set();
  const server = net.createServer(raw => {
    sockets.add(raw);
    raw.on('close', () => sockets.delete(raw));
    let s = raw,
      buf = '',
      data = false,
      login = null;
    const say = t => s.write(t + '\r\n');
    const line = l => {
      seen.push((s.encrypted ? '[tls] ' : '') + l);
      if (o.closeOn && l.startsWith(o.closeOn)) return raw.destroy();
      if (login) {
        login.push(Buffer.from(l, 'base64').toString());
        if (login.length === 1) return say('334 UGFzc3dvcmQ6');
        const right = login[0] === 'box@x.org' && login[1] === 'päss';
        login = null;
        return say(right ? '235 ok' : '535 wrong password');
      }
      if (/^EHLO /.test(l))
        return say(
          ['250-test', o.starttls && !s.encrypted && '250-STARTTLS', o.auth && '250-AUTH ' + o.auth, '250 SIZE 1000000']
            .filter(Boolean)
            .join('\r\n'),
        );
      if (l === 'STARTTLS') {
        // A man in the middle could put answers of its own behind "go ahead". They must not be read as the server's.
        if (o.starttls === 'inject') return s.write('220 go ahead\r\n250 AUTH PLAIN\r\n');
        say('220 go ahead');
        raw.removeAllListeners('data');
        s = new tls.TLSSocket(raw, { isServer: true, ...o.starttls });
        s.on('data', read).on('error', () => {});
        return;
      }
      if (/^AUTH PLAIN /.test(l))
        return say(Buffer.from(l.slice(11), 'base64').toString() === '\0box@x.org\0päss' ? '235 ok' : '535 wrong');
      if (l === 'AUTH LOGIN') {
        login = [];
        return say('334 VXNlcm5hbWU6');
      }
      if (/^RCPT/.test(l)) return say(o.rcpt || '250 ok');
      if (l === 'DATA') {
        data = true;
        return say('354 go');
      }
      if (l === 'QUIT') {
        say('221 bye');
        return s.end();
      }
      say('250 ok');
    };
    const read = d => {
      buf += d;
      for (;;) {
        if (data) {
          const i = buf.indexOf('\r\n.\r\n');
          if (i < 0) return;
          const [head, body] = buf.slice(0, i).split('\r\n\r\n');
          inbox.push({ head, text: Buffer.from(body, 'base64').toString() });
          buf = buf.slice(i + 5);
          data = false;
          say('250 queued');
          continue;
        }
        const i = buf.indexOf('\r\n');
        if (i < 0) return;
        const l = buf.slice(0, i);
        buf = buf.slice(i + 2);
        line(l);
      }
    };
    raw.on('error', () => {}).on('data', read);
    say('220 ready');
  });
  return new Promise(r =>
    server.listen(0, o.host || '127.0.0.1', () => r({ o, inbox, seen, port: server.address().port, server, sockets })),
  );
}
const close = m =>
  new Promise(r => {
    m.server.close(r);
    for (const s of m.sockets) s.destroy();
  });

// Sends n emails from a new process and gives what happened to each: "sent" or "failed: <the reason>"
const SEND = `const mail = require('./mail');
(async () => {
  for (let i = 0; i < Number(process.argv[2]); i++)
    await mail.send(process.argv[1], 'Hello', 'Body text').then(() => console.log('sent'), e => console.log('failed: ' + e.message));
})();`;
const send = (env, { to = 'ana@x.org', n = 1 } = {}) =>
  new Promise(ok =>
    execFile(
      process.execPath,
      ['-e', SEND, to, String(n)],
      { cwd: __dirname, env: { ...base, ...env } },
      (e, out, err) => ok({ said: out.trim().split('\n'), err }),
    ),
  );
const via = (m, more = {}) => ({ SMTP_HOST: m.o.host || '127.0.0.1', SMTP_PORT: String(m.port), ...more });

test('signing in to the mail server with AUTH PLAIN, AUTH LOGIN, or not at all', async () => {
  const m = await stand({ auth: 'LOGIN' });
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
    await close(m);
  }
});

test('when the mail server fails or refuses, the reason is given', async () => {
  const m = await stand({ auth: 'PLAIN' });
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
    await close(m);
  }
  // Nothing listens there any more
  const [gone] = (await send(via(m))).said;
  assert.match(gone, /^failed: .*ECONNREFUSED/);

  // Not set up: nothing is sent, and a half setup says what is missing
  assert.deepEqual((await send({})).said, ['failed: Email is not set up.']);
  const half = await send(via(m, { BASE_URL: '' }));
  assert.deepEqual(half.said, ['failed: Email is not set up.']);
  assert.match(half.err, /Email is off\. It needs SMTP_HOST, MAIL_FROM \(an email address\) and BASE_URL/);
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
    const m = await stand({ host: '127.0.0.2', auth: 'PLAIN' });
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
      await close(m);
    }
  },
);

test('reminders: one email per person, for what is due today or tomorrow, in their language', async () => {
  const m = await stand({ auth: 'PLAIN' });
  Object.assign(process.env, { ...base, ...via(m), DATA_DIR: path.join(dir, 'reminders') });
  const { run } = require('./db'),
    { remind } = require('./reminders');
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
    const to = who => m.inbox.find(x => x.head.includes(`To: <${who}@x.org>`)),
      a = to('ana'),
      b = to('ben');
    const subject = h =>
      [
        ...h
          .split('Subject: ')[1]
          .split('\r\nDate')[0]
          .matchAll(/\?B\?(.*?)\?=/g),
      ]
        .map(x => Buffer.from(x[1], 'base64').toString())
        .join('');
    assert.equal(subject(a.head), '3 things due soon on Debate tracker');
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
    assert.doesNotMatch(subject(b.head), /due soon on/, 'in their own language');
    assert.deepEqual(await remind(), { sent: 0, failed: 0 }, 'once only');

    // One thing due today has its own subject
    run('DELETE FROM team_speakers WHERE user_id = ?', ben);
    item('debate', 'https://youtu.be/b', 'THW today', '', day(0));
    assert.deepEqual(await remind(), { sent: 1, failed: 0 });
    assert.equal(subject(m.inbox[2].head), 'Due today on Debate tracker');
  } finally {
    await close(m);
  }
  // A cron job without email set up counts as failed and says why
  const r = await new Promise(ok =>
    execFile(process.execPath, ['remind.js'], { cwd: __dirname, env: { ...base, DATA_DIR: dir } }, (e, out, err) =>
      ok({ code: e?.code ?? 0, out, err }),
    ),
  );
  assert.equal(r.code, 1);
  assert.equal(r.out.trim(), '0 reminder emails sent.');
  assert.match(r.err, /Email is not set up, so nothing can be sent/);
});

test("the admin's test email", async () => {
  const m = await stand({ auth: 'PLAIN' }),
    PORT = 17900 + (process.pid % 1000), // each test file has its own range, as they run at the same time
    env = { ...base, ...via(m), DATA_DIR: path.join(dir, 'admin'), PORT: String(PORT), HOST: '127.0.0.1' };
  const out = execFileSync(process.execPath, ['create-admin.js', 'boss@x.org', 'Boss'], { cwd: __dirname, env });
  const server = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise(r => server.stdout.once('data', r));
  try {
    let cookie = '';
    const api = async (method, url, data) => {
      const r = await fetch(`http://127.0.0.1:${PORT}/api${url}`, {
        method,
        headers: { 'Content-Type': 'application/json', cookie },
        body: method === 'GET' ? undefined : JSON.stringify(data || {}),
      });
      cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie;
      return { status: r.status, ...(await r.json()) };
    };
    const temp = /password: (\S+)/.exec(out.toString())[1];
    assert.equal((await api('POST', '/login', { email: 'boss@x.org', password: temp })).status, 200);
    assert.equal((await api('POST', '/password', { current: temp, next: 'long-password-1' })).status, 200);
    assert.equal((await api('POST', '/admin/mail')).status, 200);
    for (let i = 0; i < 100 && !m.inbox.length; i++) await new Promise(r => setTimeout(r, 20));
    assert.equal(m.inbox.length, 1);
    assert.match(m.inbox[0].head, /^To: <boss@x\.org>$/m);
    assert.match(m.inbox[0].text, /^Email works\./);
    m.o.rcpt = '550 mailbox unavailable';
    const r = await api('POST', '/admin/mail');
    assert.equal(r.status, 400);
    assert.equal(r.error, 'It did not work. The mail server answered: 550 mailbox unavailable');
  } finally {
    server.kill();
    await close(m);
  }
});
