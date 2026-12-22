'use strict';
// A stand-in for a mailbox's server, which keeps the emails it gets instead of sending them. It accepts box@x.org, päss.
const net = require('node:net');
const tls = require('node:tls');

// A header with encoded words: =?UTF-8?B?…?= =?UTF-8?B?…?=
const words = text => [...text.matchAll(/\?B\?(.*?)\?=/g)].map(m => Buffer.from(m[1], 'base64').toString()).join('');

// o can change while it runs: auth is what it offers ('PLAIN LOGIN', 'LOGIN' or ''),
// pieces sends an answer in two parts,
// starttls is { key, cert } or 'inject', rcpt is its answer to RCPT, and closeOn closes the connection at that command.
// seen lists every command, with [tls] in front of those that came encrypted.
function mailServer(o = {}) {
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
    const inPieces = t => {
      s.write(t.slice(0, 20));
      setTimeout(() => say(t.slice(20)), 5);
    };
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
        return (o.pieces ? inPieces : say)(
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
          inbox.push({
            to: /^To: <(.*)>/m.exec(head)[1],
            subject: words(head.split('Subject: ')[1].split('\r\nDate')[0]),
            head,
            text: Buffer.from(body, 'base64').toString(),
          });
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
  const close = () =>
    new Promise(r => {
      server.close(r);
      for (const s of sockets) s.destroy();
    });
  return new Promise(r =>
    server.listen(0, o.host || '127.0.0.1', () => r({ o, inbox, seen, port: server.address().port, close })),
  );
}

// The settings to send email through it
const via = (m, more = {}) => ({
  SMTP_HOST: m.o.host || '127.0.0.1',
  SMTP_PORT: String(m.port),
  SMTP_USER: 'box@x.org',
  SMTP_PASS: 'päss',
  MAIL_FROM: 'box@x.org',
  BASE_URL: 'https://debate.example.com',
  ...more,
});

module.exports = { mailServer, via };
