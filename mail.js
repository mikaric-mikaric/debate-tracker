'use strict';
// Sends plain-text email through your own mailbox (SMTP). Off until SMTP_HOST, MAIL_FROM and BASE_URL are set.
const net = require('node:net');
const tls = require('node:tls');
const os = require('node:os');
const crypto = require('node:crypto');
const { EMAIL } = require('./db'); // also loads the .env file

const HOST = process.env.SMTP_HOST || '',
  PORT = Number(process.env.SMTP_PORT || 465);
const USER = process.env.SMTP_USER || '',
  PASS = process.env.SMTP_PASS || '',
  FROM = (process.env.MAIL_FROM || USER).trim();
const BASE = (process.env.BASE_URL || '').replace(/\/+$/, '');
const LOCAL = ['localhost', '127.0.0.1', '::1'].includes(HOST); // only here may mail go without encryption
const on = !!(HOST && EMAIL.test(FROM) && /^https?:\/\//.test(BASE));
if (HOST && !on) console.error('Email is off. It needs SMTP_HOST, MAIL_FROM (an email address) and BASE_URL.');

// Protects your mailbox if something goes wrong. Reminders may use three quarters, so password resets always have room.
const MAX_PER_HOUR = Number(process.env.SMTP_MAX_PER_HOUR) || 200,
  MAX_REMINDERS = Math.floor(MAX_PER_HOUR * 0.75);
let sent = [];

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
  socket.setTimeout(20000);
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
    const t = setTimeout(() => socket.destroy(new Error('Could not reach the mail server in time.')), 20000);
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

async function send(to, subject, body, reminder = false) {
  if (!on) throw new Error('Email is not set up.');
  if (!EMAIL.test(to)) throw new Error('That is not an email address.');
  sent = sent.filter(t => t > Date.now() - 3600e3);
  if (sent.length >= (reminder ? MAX_REMINDERS : MAX_PER_HOUR))
    throw Object.assign(new Error(`Not sent, because ${sent.length} emails went out in the last hour.`), {
      full: true,
    });
  sent.push(Date.now());

  let socket =
    PORT === 465
      ? await opened(tls.connect({ host: HOST, port: PORT, servername: net.isIP(HOST) ? '' : HOST }), 'secureConnect')
      : await opened(net.connect({ host: HOST, port: PORT }), 'connect');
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
      socket = await opened(
        tls.connect({ socket, servername: net.isIP(HOST) ? '' : HOST, host: HOST }),
        'secureConnect',
      );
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
    await smtp.ask(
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
      ].join('\r\n'),
      '2',
    );
    smtp
      .ask('QUIT', '2')
      .catch(() => {})
      .finally(() => socket.destroy());
  } catch (e) {
    socket.destroy();
    throw e;
  }
}

module.exports = { on, send, base: BASE, header, lines };
