'use strict';
// Links sent by email: to confirm an address, and to choose a new password.
const { EMAIL, BASE_URL, smtp } = require('../config');
const { get, run } = require('../db');
const { Fail } = require('../errors');
const { post } = require('../mail/mail');
const { sha, secret } = require('../util/secrets');

// The database keeps only a hash of each link. The link has the token after #, so it does not end up in server logs.
function emailLink(user, kind, hours) {
  const t = secret();
  dropLinks(user.id, kind); // only the newest link works
  run(
    'INSERT INTO email_links VALUES (?, ?, ?, ?, ?)',
    sha(t),
    user.id,
    kind,
    user.username,
    Date.now() + hours * 3600e3,
  );
  return `${BASE_URL}/#${kind}-${t}`;
}
function linkUser(b, kind) {
  const l =
    typeof b.token === 'string' &&
    get('SELECT * FROM email_links WHERE token_hash = ? AND kind = ? AND expires > ?', sha(b.token), kind, Date.now());
  const u = l && get('SELECT * FROM users WHERE id = ? AND username = ?', l.user_id, l.email); // not if the address was changed since
  if (!u) throw new Fail(410, 'This link has expired or was already used. Ask for a new one.');
  return u;
}
function sendConfirm(u) {
  if (!smtp.on || u.verified || !EMAIL.test(u.username)) return;
  post(
    u,
    'Confirm your email for Debate tracker',
    'Hi {0},\n\nOpen this link to confirm that this is your email address:\n\n{1}\n\nIt works for 3 days. If you did not create an account on Debate tracker, ignore this email and do not open the link.\n',
    u.name,
    emailLink(u, 'confirm', 72),
  );
}
// Makes a person's links of one kind useless, or all of them
const dropLinks = (userId, kind) =>
  run('DELETE FROM email_links WHERE user_id = ? AND coalesce(?, kind) = kind', userId, kind ?? null);
function cleanup() {
  run('DELETE FROM email_links WHERE expires < ?', Date.now());
}

module.exports = { emailLink, linkUser, sendConfirm, dropLinks, cleanup };
