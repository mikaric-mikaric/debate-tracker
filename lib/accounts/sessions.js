'use strict';
// Who is signed in, and where a request comes from. The browser has a cookie with a secret; the database only its hash.
const crypto = require('node:crypto');
const net = require('node:net');
const { BASE_URL, TRUST_PROXY } = require('../config');
const { get, run } = require('../db');
const { DAY } = require('../util/days');
const { sha } = require('../util/secrets');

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
    req.socket.encrypted || BASE_URL.startsWith('https://') || /^https/.test(req.headers['x-forwarded-proto'] || '');
  res.appendHeader('Set-Cookie', `${name}=${value}; ${rules}; HttpOnly; Max-Age=${seconds}${secure ? '; Secure' : ''}`);
}
function startSession(req, res, userId) {
  const t = crypto.randomBytes(32).toString('base64url');
  run('INSERT INTO sessions VALUES (?, ?, ?)', sha(t), userId, Date.now() + SESSION_DAYS * DAY);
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

// Signs someone out everywhere, for example after a new password
const endSessions = userId => run('DELETE FROM sessions WHERE user_id = ?', userId);
// Signs this browser out. It also forgets the answers it kept (see sendJson in http/reply.js), such as the private calendar link.
function endSession(req, res) {
  const t = cookieOf(req);
  if (t) run('DELETE FROM sessions WHERE token_hash = ?', sha(t));
  setCookie(req, res, '', 0);
  res.setHeader('Clear-Site-Data', '"cache"');
}
function cleanup() {
  run('DELETE FROM sessions WHERE expires < ?', Date.now());
}

module.exports = { cookieOf, currentUser, setCookie, startSession, endSession, endSessions, ipOf, cleanup };
