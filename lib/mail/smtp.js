'use strict';
// Talks to a mailbox's server (SMTP) to send one plain-text email. It uses encryption from the start (port 465) or turns
// it on (STARTTLS, other ports); only a mail server on this same computer is used without.
const net = require('node:net');
const tls = require('node:tls');
const os = require('node:os');
const crypto = require('node:crypto');
const { smtp: settings } = require('../config');

const { host: HOST, port: PORT, user: USER, pass: PASS, from: FROM } = settings,
  LOCAL = ['localhost', '127.0.0.1', '::1'].includes(HOST),
  WAIT = 20000; // for each answer, in milliseconds

// One conversation with the mail server: ask(command, expected first digit) waits for each answer
function talk(socket) {
  let text = '',
    waiting = null,
    dead = null;
  const check = () => {
    if (!waiting) return;
    const m = /^(?:\d{3}-.*\r?\n)*(\d{3})(?: .*)?\r?\n/.exec(text);
    if (m) {
      const w = waiting,
        reply = m[0];
      waiting = null;
      text = text.slice(reply.length);
      w.ok([m[1], reply.trim()]);
    } else if (dead) {
      const w = waiting;
      waiting = null;
      w.no(dead);
    }
  };
  const data = d => {
      text += d;
      check();
    },
    fail = e => {
      dead ??= e instanceof Error ? e : new Error('The mail server closed the connection.');
      check();
    };
  const timeout = () => socket.destroy(new Error('The mail server did not answer in time.'));
  socket.setEncoding('utf8');
  socket.setTimeout(WAIT);
  socket.on('data', data).on('error', fail).on('close', fail).on('timeout', timeout);
  return {
    async ask(command, expected) {
      if (command !== null) socket.write(command + '\r\n');
      const [code, reply] = await new Promise((ok, no) => {
        waiting = { ok, no };
        check();
      });
      if (code[0] !== expected) throw new Error(`The mail server answered: ${reply.slice(0, 300)}`);
      return reply;
    },
    release() {
      socket.off('data', data).off('error', fail).off('close', fail).off('timeout', timeout);
      if (text) throw new Error('The mail server sent unexpected data.');
    },
  };
}
const opened = (socket, event) =>
  new Promise((ok, no) => {
    const t = setTimeout(() => socket.destroy(new Error('Could not reach the mail server in time.')), WAIT);
    socket
      .once(event, () => {
        clearTimeout(t);
        socket.off('error', no);
        ok(socket);
      })
      .once('error', e => {
        clearTimeout(t);
        no(e);
      });
  });
const secured = options =>
  opened(tls.connect({ ...options, host: HOST, servername: net.isIP(HOST) ? '' : HOST }), 'secureConnect');

const b64 = s => Buffer.from(s, 'utf8').toString('base64');
const lines = s => (s.match(/.{1,76}/g) || []).join('\r\n');
// Subjects are split into encoded pieces. The mail standard allows 75 characters each, so a piece holds at most 39 bytes of text.
function header(s) {
  const parts = [''];
  for (const c of s.replace(/[\r\n]+/g, ' ')) {
    if (Buffer.byteLength(parts.at(-1) + c) > 39) parts.push('');
    parts[parts.length - 1] += c;
  }
  return parts.map(p => `=?UTF-8?B?${b64(p)}?=`).join('\r\n ');
}
const message = (to, subject, body) =>
  [
    `From: ${header('Debate tracker')} <${FROM}>`,
    `To: <${to}>`,
    `Subject: ${header(subject)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomUUID()}@${FROM.split('@')[1]}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    'Auto-Submitted: auto-generated',
    '',
    lines(b64(body)),
    '.',
  ].join('\r\n');

// The caller has checked that to is an email address, so it cannot hold a line break and with it another command
async function deliver(to, subject, body) {
  let socket =
    PORT === 465 ? await secured({ port: PORT }) : await opened(net.connect({ host: HOST, port: PORT }), 'connect');
  try {
    const me = /^[\w.-]+$/.test(os.hostname()) ? os.hostname() : 'localhost';
    let smtp = talk(socket);
    await smtp.ask(null, '2');
    let can = await smtp.ask('EHLO ' + me, '2');
    if (PORT !== 465 && !LOCAL) {
      if (!/STARTTLS/i.test(can))
        throw new Error('The mail server does not offer encryption on this port. Use port 465.');
      await smtp.ask('STARTTLS', '2');
      smtp.release();
      socket = await secured({ socket });
      smtp = talk(socket);
      can = await smtp.ask('EHLO ' + me, '2');
    }
    if (USER) {
      if (/AUTH[ =][^\r\n]*PLAIN/i.test(can)) await smtp.ask('AUTH PLAIN ' + b64(`\0${USER}\0${PASS}`), '2');
      else {
        await smtp.ask('AUTH LOGIN', '3');
        await smtp.ask(b64(USER), '3');
        await smtp.ask(b64(PASS), '2');
      }
    }
    await smtp.ask(`MAIL FROM:<${FROM}>`, '2');
    await smtp.ask(`RCPT TO:<${to}>`, '2');
    await smtp.ask('DATA', '3');
    await smtp.ask(message(to, subject, body), '2');
    smtp
      .ask('QUIT', '2')
      .catch(() => {})
      .finally(() => socket.destroy());
  } catch (e) {
    socket.destroy();
    throw e;
  }
}

module.exports = { deliver, header, lines };
