'use strict';
// Signing up, in and out, and the links from emails
const { run, tx } = require('../db');
const { smtp, google } = require('../config');
const { Fail, bad } = require('../errors');
const { password, typedPassword, email, langOf, FIELD } = require('../checks');
const { tabOrder } = require('../admin/tabs');
const { lookUp } = require('../directory/records');
const { post } = require('../mail/mail');
const { emailLink, linkUser, sendConfirm, dropLinks } = require('./links');
const { hashPassword, checkPassword } = require('./passwords');
const { startSession, endSession, endSessions, ipOf } = require('./sessions');
const tries = require('./tries');
const { byEmail, freeEmail, addUser } = require('./users');

const routes = [
  // What the page needs before anyone signs in
  {
    method: 'GET',
    path: '/api/config',
    access: 'public',
    handle: () => ({ google: google.on, mail: smtp.on, tabs: tabOrder() }),
  },
  {
    method: 'POST',
    path: '/api/signup',
    access: 'public',
    handle: async ({ req, res, data }) => {
      const name = FIELD.name(data.name),
        e = email(data.email),
        pw = password(data.password);
      if (!['speaker', 'coach'].includes(data.role)) throw bad('Choose speaker or coach.'); // never admin
      tries.limit('signup|' + ipOf(req), 60, 'Too many new accounts from this network. Try again in 15 minutes.');
      freeEmail(e, 0);
      const hash = await hashPassword(pw);
      freeEmail(e, 0); // checked again, because hashing takes a moment
      const u = addUser({ email: e, name, role: data.role, password: hash, lang: langOf(data.lang) });
      startSession(req, res, u.id);
      lookUp();
      sendConfirm(u);
      return {};
    },
  },
  {
    method: 'POST',
    path: '/api/login',
    access: 'public',
    handle: async ({ req, res, data }) => {
      const name = typeof data.email === 'string' ? data.email.trim().toLowerCase().slice(0, 254) : '',
        ip = ipOf(req);
      // Guesses for one account, and for many accounts from one place
      tries.limit(ip + '|' + name, 10, tries.WRONG_PASSWORDS);
      tries.limit(ip, 100, tries.WRONG_PASSWORDS);
      const u = byEmail(name),
        ok = await checkPassword(typedPassword(data.password), u?.password);
      if (!u || !ok) throw new Fail(401, 'Wrong email or password.');
      tries.clear(ip + '|' + name);
      tries.undo(ip);
      startSession(req, res, u.id);
      return {};
    },
  },
  {
    method: 'POST',
    path: '/api/logout',
    access: 'public',
    handle: ({ req, res }) => {
      endSession(req, res);
      return {};
    },
  },
  {
    method: 'POST',
    path: '/api/forgot',
    access: 'public',
    handle: ({ req, data }) => {
      if (!smtp.on) throw bad('This site cannot send email. Ask an admin to reset your password.');
      const e = email(data.email),
        key = 'forgot|' + e;
      tries.limit('forgot|' + ipOf(req), 30, 'Too many requests. Try again in 15 minutes.');
      const u = byEmail(e);
      if (u && tries.count(key) < 3) {
        tries.add(key);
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
    path: '/api/reset',
    access: 'public',
    handle: async ({ req, res, data }) => {
      linkUser(data, 'reset');
      const hash = await hashPassword(password(data.password)),
        u = linkUser(data, 'reset'); // checked again, because hashing takes a moment
      tx(() => {
        run('UPDATE users SET password = ?, must_change = 0, verified = 1 WHERE id = ?', hash, u.id); // opening the link also proves the address
        endSessions(u.id);
        dropLinks(u.id);
        startSession(req, res, u.id);
      });
      return {};
    },
  },
  {
    method: 'POST',
    path: '/api/confirm',
    access: 'public',
    handle: ({ data }) => {
      const u = linkUser(data, 'confirm');
      tx(() => {
        run('UPDATE users SET verified = 1 WHERE id = ?', u.id);
        dropLinks(u.id, 'confirm');
      });
      return { email: u.username };
    },
  },
];

module.exports = { routes };
