'use strict';
// Signed-in sessions, limits on wrong passwords, and the links that are sent by email
const crypto = require('node:crypto');
const net = require('node:net');
const { EMAIL, log, get, run } = require('../db');
const mail = require('../mail');
const Lang = require('../public/lang.js');
const { Fail, sha } = require('./common');

const TRUST_PROXY = Number(process.env.TRUST_PROXY) || 0; // how many web servers are in front of this one
const SESSION_DAYS = 30;

const cookieOf = (req, name = 'sid') => new RegExp(`(?:^|;\\s*)${name}=([\\w.-]+)`).exec(req.headers.cookie || '')?.[1];
function currentUser(req) {
  const t = cookieOf(req);
  return (
    t &&
    get(
      'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires > ?',
      sha(t),
      Date.now(),
    )
  );
}
function setCookie(req, res, value, seconds, name = 'sid', rules = 'Path=/; SameSite=Strict') {
  const secure =
    req.socket.encrypted || mail.base.startsWith('https://') || /^https/.test(req.headers['x-forwarded-proto'] || '');
  res.appendHeader('Set-Cookie', `${name}=${value}; ${rules}; HttpOnly; Max-Age=${seconds}${secure ? '; Secure' : ''}`);
}
function startSession(req, res, userId) {
  const t = crypto.randomBytes(32).toString('base64url');
  run('INSERT INTO sessions VALUES (?, ?, ?)', sha(t), userId, Date.now() + SESSION_DAYS * 864e5);
  setCookie(req, res, t, SESSION_DAYS * 86400);
}
// An IPv6 address as its block of 2^64 addresses (the first four parts), such as 2001:db8:0:1::/64
function block(a) {
  const [head, tail] = a.split('%')[0].split('::'),
    h = head ? head.split(':') : [],
    t = tail ? tail.split(':') : [],
    parts = [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return (
    parts
      .slice(0, 4)
      .map(p => (parseInt(p, 16) || 0).toString(16))
      .join(':') + '::/64'
  );
}
// Where a request comes from, for the limits on tries. Each web server adds the address it saw to the end of the list;
// anything before that can be made up by the visitor. One home or phone with IPv6 usually has a whole block of
// addresses to choose from, so the block counts as one, or each limit could be dodged by changing address.
function ipOf(req) {
  const a =
    (TRUST_PROXY > 0 && (req.headers['x-forwarded-for'] || '').split(',').at(-TRUST_PROXY)?.trim()) ||
    req.socket.remoteAddress ||
    '';
  return net.isIPv6(a) && !a.includes('.') ? block(a) : a; // an IPv4 address written as IPv6 (::ffff:1.2.3.4) stays
}

// At most 10 wrong passwords per address and email in 15 minutes
const tries = new Map(),
  WINDOW = 15 * 60e3;
const attempts = k => {
  const e = tries.get(k);
  return e && e.until > Date.now() ? e.n : 0;
};
const addAttempt = k => tries.set(k, { n: attempts(k) + 1, until: Date.now() + WINDOW });
function cleanup() {
  // every 15 minutes
  for (const [k, e] of tries) if (e.until < Date.now()) tries.delete(k);
  run('DELETE FROM sessions WHERE expires < ?', Date.now());
  run('DELETE FROM email_links WHERE expires < ?', Date.now());
}

/* ---------- links sent by email ---------- */
// The database keeps only a hash of each link. The link has the token after #, so it does not end up in server logs.
function emailLink(user, kind, hours) {
  const t = crypto.randomBytes(32).toString('base64url');
  run('DELETE FROM email_links WHERE user_id = ? AND kind = ?', user.id, kind);
  run(
    'INSERT INTO email_links VALUES (?, ?, ?, ?, ?)',
    sha(t),
    user.id,
    kind,
    user.username,
    Date.now() + hours * 3600e3,
  );
  return `${mail.base}/#${kind}-${t}`;
}
function linkUser(b, kind) {
  const l =
    typeof b.token === 'string' &&
    get('SELECT * FROM email_links WHERE token_hash = ? AND kind = ? AND expires > ?', sha(b.token), kind, Date.now());
  const u = l && get('SELECT * FROM users WHERE id = ? AND username = ?', l.user_id, l.email); // not if the address was changed since
  if (!u) throw new Fail(410, 'This link has expired or was already used. Ask for a new one.');
  return u;
}
const post = (u, subject, body, ...args) =>
  mail
    .send(u.username, Lang.text(u.lang || 'en', subject), Lang.text(u.lang || 'en', body, args))
    .catch(e => log('An email was not sent:', e.message)); // nobody waits for it
function sendConfirm(u) {
  if (!mail.on || u.verified || !EMAIL.test(u.username)) return;
  post(
    u,
    'Confirm your email for Debate tracker',
    'Hi {0},\n\nOpen this link to confirm that this is your email address:\n\n{1}\n\nIt works for 3 days. If you did not create an account on Debate tracker, ignore this email and do not open the link.\n',
    u.name,
    emailLink(u, 'confirm', 72),
  );
}

module.exports = {
  cookieOf,
  currentUser,
  setCookie,
  startSession,
  ipOf,
  WINDOW,
  tries,
  attempts,
  addAttempt,
  cleanup,
  emailLink,
  linkUser,
  post,
  sendConfirm,
};
