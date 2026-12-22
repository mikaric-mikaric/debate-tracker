'use strict';
// Accounts: sign-up, sign-in, passwords, email confirmation and personal settings
const { EMAIL, get, run, tx, hashPassword, checkPassword } = require('../db');
const mail = require('../mail');
const { Fail, bad, password, email, langOf, sha, FIELD } = require('./common');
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
const { tabOrder } = require('./settings');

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
  {
    method: 'GET',
    path: /^\/api\/config$/,
    access: 'public',
    handle: () => ({ google: googleOn, mail: mail.on, tabs: tabOrder() }),
  },
  {
    method: 'POST',
    path: /^\/api\/signup$/,
    access: 'public',
    handle: async ({ req, res, data }) => {
      const name = FIELD.name(data.name),
        e = email(data.email),
        pw = password(data.password),
        key = 'signup|' + ipOf(req);
      if (!['speaker', 'coach'].includes(data.role)) throw bad('Choose speaker or coach.'); // never admin
      if (attempts(key) >= 60) throw new Fail(429, 'Too many new accounts from this network. Try again in 15 minutes.');
      addAttempt(key);
      freeEmail(e, 0);
      const hash = await hashPassword(pw);
      freeEmail(e, 0); // checked again, because hashing takes a moment
      const id = run(
        'INSERT INTO users (username, name, role, password, must_change, lang) VALUES (?, ?, ?, ?, 0, ?)',
        e,
        name,
        data.role,
        hash,
        langOf(data.lang),
      ).lastInsertRowid;
      startSession(req, res, Number(id));
      records.lookUp();
      sendConfirm(userRow(Number(id)));
      return {};
    },
  },
  {
    method: 'POST',
    path: /^\/api\/forgot$/,
    access: 'public',
    handle: ({ req, data }) => {
      if (!mail.on) throw bad('This site cannot send email. Ask an admin to reset your password.');
      const e = email(data.email),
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
  },
  {
    method: 'POST',
    path: /^\/api\/reset$/,
    access: 'public',
    handle: async ({ req, res, data }) => {
      linkUser(data, 'reset');
      const hash = await hashPassword(password(data.password)),
        u = linkUser(data, 'reset'); // checked again, because hashing takes a moment
      tx(() => {
        run('UPDATE users SET password = ?, must_change = 0, verified = 1 WHERE id = ?', hash, u.id); // opening the link also proves the address
        run('DELETE FROM sessions WHERE user_id = ?', u.id);
        run('DELETE FROM email_links WHERE user_id = ?', u.id);
        startSession(req, res, u.id);
      });
      return {};
    },
  },
  {
    method: 'POST',
    path: /^\/api\/confirm$/,
    access: 'public',
    handle: ({ data }) => {
      const u = linkUser(data, 'confirm');
      tx(() => {
        run('UPDATE users SET verified = 1 WHERE id = ?', u.id);
        run("DELETE FROM email_links WHERE user_id = ? AND kind = 'confirm'", u.id);
      });
      return { email: u.username };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/me\/confirm$/,
    access: 'user',
    handle: ({ user }) => {
      const key = 'confirm|' + user.id;
      if (!mail.on || !EMAIL.test(user.username)) throw bad('This site cannot send email to you.');
      if (user.verified) return {};
      if (attempts(key) >= 3)
        throw new Fail(429, 'Several links were sent already. Check your spam folder, or try again in 15 minutes.');
      addAttempt(key);
      sendConfirm(user);
      return {};
    },
  },
  {
    method: 'PUT',
    path: /^\/api\/me\/language$/,
    access: 'user',
    handle: ({ user, data }) => {
      run('UPDATE users SET lang = ? WHERE id = ?', langOf(data.lang), user.id);
      return {};
    },
  },
  {
    method: 'PUT',
    path: /^\/api\/me\/name$/,
    access: 'user',
    handle: ({ user, data }) => {
      const name = FIELD.name(data.name);
      if (name !== user.name) {
        run('UPDATE users SET name = ? WHERE id = ?', name, user.id);
        records.forget(user.id); // Debate Directory is searched by name
      }
      return {};
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/me\/google$/,
    access: 'user',
    handle: ({ user }) => {
      // Without a password, the person could no longer sign in
      if (!user.password) throw bad('Set a password before you disconnect Google.');
      run('UPDATE users SET google_sub = NULL WHERE id = ?', user.id);
      return {};
    },
  },
  {
    method: 'PUT',
    path: /^\/api\/me\/reminders$/,
    access: 'user',
    handle: ({ user, data }) => {
      run('UPDATE users SET reminders = ? WHERE id = ?', data.on === true ? 1 : 0, user.id);
      return {};
    },
  },
  {
    method: 'POST',
    path: /^\/api\/login$/,
    access: 'public',
    handle: async ({ req, res, data }) => {
      const name = typeof data.email === 'string' ? data.email.trim().toLowerCase().slice(0, 254) : '',
        ip = ipOf(req),
        key = ip + '|' + name;
      if (attempts(key) >= 10 || attempts(ip) >= 100)
        throw new Fail(429, 'Too many wrong passwords. Try again in 15 minutes.');
      addAttempt(key);
      addAttempt(ip); // counted before the slow check, so parallel guesses do not slip through
      const u = get('SELECT * FROM users WHERE username = ?', name);
      const ok = await checkPassword(typeof data.password === 'string' ? data.password.slice(0, 200) : '', u?.password);
      if (!u || !ok) throw new Fail(401, 'Wrong email or password.');
      tries.delete(key);
      const e = tries.get(ip);
      if (e) e.n--;
      startSession(req, res, u.id);
      return {};
    },
  },
  {
    method: 'POST',
    path: /^\/api\/logout$/,
    access: 'public',
    handle: ({ req, res }) => {
      const t = cookieOf(req);
      if (t) run('DELETE FROM sessions WHERE token_hash = ?', sha(t));
      setCookie(req, res, '', 0);
      // The browser may keep copies of answers (see json() in server.js), such as the private calendar link. They go now.
      res.setHeader('Clear-Site-Data', '"cache"');
      return {};
    },
  },
  {
    method: 'GET',
    path: /^\/api\/me$/,
    access: 'temp',
    handle: ({ user }) => ({
      // the calendar link and the page of shared materials only to their owner, not in admin lists
      user: { ...publicUser(user), calendar: user.feed || null, library: user.library || null },
      teams: user.must_change ? [] : myTeams(user),
    }),
  },
  {
    method: 'POST',
    path: /^\/api\/password$/,
    access: 'temp',
    handle: async ({ req, res, user, data }) => {
      const key = 'pw|' + user.id;
      if (attempts(key) >= 10) throw new Fail(429, 'Too many wrong passwords. Try again in 15 minutes.');
      addAttempt(key);
      // An account made with Google has no password yet, so its first one needs no current password
      if (
        user.password &&
        !(await checkPassword(typeof data.current === 'string' ? data.current.slice(0, 200) : '', user.password))
      )
        throw bad('The current password is wrong.');
      tries.delete(key);
      if (password(data.next) === data.current) throw bad('Choose a password different from the current one.');
      const hash = await hashPassword(data.next);
      tx(() => {
        run('UPDATE users SET password = ?, must_change = 0 WHERE id = ?', hash, user.id);
        run('DELETE FROM sessions WHERE user_id = ?', user.id);
        run("DELETE FROM email_links WHERE user_id = ? AND kind = 'reset'", user.id); // an older reset link must not undo this
        startSession(req, res, user.id);
      });
      return {};
    },
  },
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
