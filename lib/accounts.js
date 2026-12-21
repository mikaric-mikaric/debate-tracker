'use strict';
// Accounts: sign-up, sign-in, passwords, email confirmation and personal settings
const { EMAIL, get, run, tx, hashPassword, checkPassword } = require('../db');
const mail = require('../mail');
const { Fail, bad, text, password, email, langOf, sha } = require('./common');
const {
  cookieOf,
  setCookie,
  startSession,
  ipOf,
  tries,
  attempts,
  addAttempt,
  emailLink,
  linkUser,
  post,
  sendConfirm,
} = require('./sessions');
const { googleOn } = require('./google');
const records = require('./records');
const { userRow } = require('./access');
const { myTeams } = require('./teams');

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

const routes = [
  ['GET', /^\/api\/config$/, 'public', () => ({ google: googleOn, mail: mail.on })],
  [
    'POST',
    /^\/api\/signup$/,
    'public',
    async ({ req, res, b }) => {
      const name = text(b.name, 'Name', 100),
        e = email(b.email),
        pw = password(b.password),
        key = 'signup|' + ipOf(req);
      if (!['speaker', 'coach'].includes(b.role)) throw bad('Choose speaker or coach.'); // never admin
      if (attempts(key) >= 60) throw new Fail(429, 'Too many new accounts from this network. Try again in 15 minutes.');
      addAttempt(key);
      freeEmail(e, 0);
      const hash = await hashPassword(pw);
      freeEmail(e, 0); // checked again, because hashing takes a moment
      const id = run(
        'INSERT INTO users (username, name, role, password, must_change, lang) VALUES (?, ?, ?, ?, 0, ?)',
        e,
        name,
        b.role,
        hash,
        langOf(b.lang),
      ).lastInsertRowid;
      startSession(req, res, Number(id));
      records.lookUp();
      sendConfirm(userRow(Number(id)));
      return {};
    },
  ],
  [
    'POST',
    /^\/api\/forgot$/,
    'public',
    ({ req, b }) => {
      if (!mail.on) throw bad('This site cannot send email. Ask an admin to reset your password.');
      const e = email(b.email),
        ip = 'forgot|' + ipOf(req),
        key = 'forgot|' + e;
      if (attempts(ip) >= 30) throw new Fail(429, 'Too many requests. Try again in 15 minutes.');
      addAttempt(ip);
      const u = get('SELECT * FROM users WHERE username = ?', e);
      if (u && attempts(key) < 3) {
        addAttempt(key);
        post(
          u,
          'Reset your Debate tracker password',
          'Hi {0},\n\nOpen this link to choose a new password:\n\n{1}\n\nIt works once, for 1 hour. If you did not ask for this, ignore this email. Your password stays the same.\n',
          u.name,
          emailLink(u, 'reset', 1),
        );
      }
      return {}; // the same answer either way, so nobody can find out who has an account
    },
  ],
  [
    'POST',
    /^\/api\/reset$/,
    'public',
    async ({ req, res, b }) => {
      linkUser(b, 'reset');
      const hash = await hashPassword(password(b.password)),
        u = linkUser(b, 'reset'); // checked again, because hashing takes a moment
      tx(() => {
        run('UPDATE users SET password = ?, must_change = 0, verified = 1 WHERE id = ?', hash, u.id); // opening the link also proves the address
        run('DELETE FROM sessions WHERE user_id = ?', u.id);
        run('DELETE FROM email_links WHERE user_id = ?', u.id);
        startSession(req, res, u.id);
      });
      return {};
    },
  ],
  [
    'POST',
    /^\/api\/confirm$/,
    'public',
    ({ b }) => {
      const u = linkUser(b, 'confirm');
      tx(() => {
        run('UPDATE users SET verified = 1 WHERE id = ?', u.id);
        run("DELETE FROM email_links WHERE user_id = ? AND kind = 'confirm'", u.id);
      });
      return { email: u.username };
    },
  ],
  [
    'POST',
    /^\/api\/me\/confirm$/,
    'user',
    ({ user }) => {
      const key = 'confirm|' + user.id;
      if (!mail.on || !EMAIL.test(user.username)) throw bad('This site cannot send email to you.');
      if (user.verified) return {};
      if (attempts(key) >= 3)
        throw new Fail(429, 'Several links were sent already. Check your spam folder, or try again in 15 minutes.');
      addAttempt(key);
      sendConfirm(user);
      return {};
    },
  ],
  [
    'PUT',
    /^\/api\/me\/language$/,
    'user',
    ({ user, b }) => {
      run('UPDATE users SET lang = ? WHERE id = ?', langOf(b.lang), user.id);
      return {};
    },
  ],
  [
    'PUT',
    /^\/api\/me\/reminders$/,
    'user',
    ({ user, b }) => {
      run('UPDATE users SET reminders = ? WHERE id = ?', b.on === true ? 1 : 0, user.id);
      return {};
    },
  ],
  [
    'POST',
    /^\/api\/login$/,
    'public',
    async ({ req, res, b }) => {
      const name = typeof b.email === 'string' ? b.email.trim().toLowerCase().slice(0, 254) : '',
        ip = ipOf(req),
        key = ip + '|' + name;
      if (attempts(key) >= 10 || attempts(ip) >= 100)
        throw new Fail(429, 'Too many wrong passwords. Try again in 15 minutes.');
      addAttempt(key);
      addAttempt(ip); // counted before the slow check, so parallel guesses do not slip through
      const u = get('SELECT * FROM users WHERE username = ?', name);
      const ok = await checkPassword(typeof b.password === 'string' ? b.password.slice(0, 200) : '', u?.password);
      if (!u || !ok) throw new Fail(401, 'Wrong email or password.');
      tries.delete(key);
      const e = tries.get(ip);
      if (e) e.n--;
      startSession(req, res, u.id);
      return {};
    },
  ],
  [
    'POST',
    /^\/api\/logout$/,
    'public',
    ({ req, res }) => {
      const t = cookieOf(req);
      if (t) run('DELETE FROM sessions WHERE token_hash = ?', sha(t));
      setCookie(req, res, '', 0);
      return {};
    },
  ],
  [
    'GET',
    /^\/api\/me$/,
    'temp',
    ({ user }) => ({ user: publicUser(user), teams: user.must_change ? [] : myTeams(user) }),
  ],
  [
    'POST',
    /^\/api\/password$/,
    'temp',
    async ({ req, res, user, b }) => {
      const key = 'pw|' + user.id;
      if (attempts(key) >= 10) throw new Fail(429, 'Too many wrong passwords. Try again in 15 minutes.');
      addAttempt(key);
      if (!(await checkPassword(typeof b.current === 'string' ? b.current.slice(0, 200) : '', user.password)))
        throw bad('The current password is wrong.');
      tries.delete(key);
      if (password(b.next) === b.current) throw bad('Choose a password different from the current one.');
      const hash = await hashPassword(b.next);
      tx(() => {
        run('UPDATE users SET password = ?, must_change = 0 WHERE id = ?', hash, user.id);
        run('DELETE FROM sessions WHERE user_id = ?', user.id);
        run("DELETE FROM email_links WHERE user_id = ? AND kind = 'reset'", user.id); // an older reset link must not undo this
        startSession(req, res, user.id);
      });
      return {};
    },
  ],
];

// For hosts without a terminal: creates the first admin from two settings. It does nothing once there is an admin.
async function firstAdmin() {
  const address = (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
    pw = process.env.ADMIN_PASSWORD || '';
  const none = () => !get("SELECT 1 x FROM users WHERE role = 'admin'");
  if (!address || !none()) return;
  if (!EMAIL.test(address) || pw.length < 10 || pw.length > 200)
    return console.error(
      'No admin was created. ADMIN_EMAIL must be an email address and ADMIN_PASSWORD needs 10 to 200 characters.',
    );
  const hash = await hashPassword(pw);
  if (!none()) return;
  if (get('SELECT 1 x FROM users WHERE username = ?', address))
    return console.error('No admin was created, because ADMIN_EMAIL already has an account.');
  run(
    "INSERT INTO users (username, name, role, password, must_change) VALUES (?, 'Admin', 'admin', ?, 1)",
    address,
    hash,
  );
  console.log(`Created admin ${address}. You will choose a new password when you first sign in.`);
}

module.exports = { publicUser, freeEmail, firstAdmin, routes };
