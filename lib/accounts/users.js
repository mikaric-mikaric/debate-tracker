'use strict';
// People's accounts: finding, adding and changing them. The routes are in signin.js, profile.js, google.js and admin/.
const { get, run, tx, added } = require('../db');
const { bad, missing } = require('../errors');
const { idOf } = require('../checks');
const { dropLinks } = require('./links');
const { hashPassword, tempPassword } = require('./passwords');
const { endSessions } = require('./sessions');

function userRow(id) {
  const u = get('SELECT * FROM users WHERE id = ?', idOf(id));
  if (!u) throw missing();
  return u;
}
const byEmail = email => get('SELECT * FROM users WHERE username = ?', email);
// What the page gets to know about an account
const publicUser = u => ({
  id: u.id,
  email: u.username,
  name: u.name,
  role: u.role,
  mustChange: !!u.must_change,
  hasPassword: !!u.password,
  google: !!u.google_sub,
  verified: !!u.verified,
  reminders: !!u.reminders,
  lang: u.lang,
});
function freeEmail(e, id) {
  if (get('SELECT 1 x FROM users WHERE username = ? AND id <> ?', e, id))
    throw bad('An account with that email already exists.');
  return e;
}
// Adds an account and gives its row. mustChange: the first password was made for them, so they choose their own first.
function addUser({ email, name, role, password = '', mustChange = false, googleSub = null, lang = '' }) {
  return userRow(
    added(
      run(
        `INSERT INTO users (username, name, role, password, must_change, google_sub, verified, lang, marks_since)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        email,
        name,
        role,
        password,
        mustChange ? 1 : 0,
        googleSub,
        googleSub ? 1 : 0, // Google has already checked the address
        lang,
        Date.now(),
      ),
    ),
  );
}
// Gives someone a new temporary password, for when they lost theirs or someone else got into the account. Everyone who is
// signed in to it is signed out, and Google and the calendar link are turned off, in case someone else controls them.
async function resetPassword(id) {
  const password = tempPassword(),
    hash = await hashPassword(password);
  tx(() => {
    run('UPDATE users SET password = ?, must_change = 1, google_sub = NULL, feed = NULL WHERE id = ?', hash, id);
    endSessions(id);
    dropLinks(id, 'reset');
  });
  return password;
}
// The site always keeps one admin
const isLastAdmin = user => user.role === 'admin' && get("SELECT count(*) n FROM users WHERE role = 'admin'").n === 1;

module.exports = { userRow, byEmail, publicUser, freeEmail, addUser, resetPassword, isLastAdmin };
