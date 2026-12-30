'use strict';
// Your own account: what the page knows about you, your settings and password, and deleting the account
const { run, tx } = require('../db');
const { EMAIL, smtp } = require('../config');
const { bad } = require('../errors');
const { password, typedPassword, langOf, FIELD } = require('../checks');
const records = require('../directory/records');
const { myTeams } = require('../teams/members');
const { withFresh } = require('../speeches/marks');
const { sendConfirm, dropLinks } = require('./links');
const { hashPassword, checkPassword } = require('./passwords');
const { deleteAccount } = require('./remove');
const { startSession, endSession, endSessions } = require('./sessions');
const tries = require('./tries');
const { publicUser, isLastAdmin } = require('./users');

const routes = [
  {
    method: 'GET',
    path: '/api/me',
    access: 'temp',
    handle: ({ user }) => ({
      // the calendar link, the page of shared materials and the tutorial only to their owner, not in admin lists
      user: {
        ...publicUser(user),
        calendar: user.feed || null,
        library: user.library || null,
        tutorial: user.tutorial,
        openLists: user.open_lists.split(',').filter(Boolean),
      },
      teams: user.must_change ? [] : withFresh(user, myTeams(user)),
    }),
  },
  {
    method: 'PUT',
    path: '/api/me/name',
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
    method: 'PUT',
    path: '/api/me/language',
    access: 'user',
    handle: ({ user, data }) => {
      run('UPDATE users SET lang = ? WHERE id = ?', langOf(data.lang), user.id);
      return {};
    },
  },
  {
    method: 'PUT',
    path: '/api/me/reminders',
    access: 'user',
    handle: ({ user, data }) => {
      run('UPDATE users SET reminders = ? WHERE id = ?', data.on === true ? 1 : 0, user.id);
      return {};
    },
  },
  {
    // How much of the tutorial they have seen (see step 14 in db/upgrades.js). It never goes back, so starting the
    // tutorial again does not make it open by itself.
    method: 'PUT',
    path: '/api/me/tutorial',
    access: 'user',
    handle: ({ user, data }) => {
      const seen = data.seen === 2 ? 2 : 1;
      run('UPDATE users SET tutorial = max(tutorial, ?) WHERE id = ?', seen, user.id);
      return {};
    },
  },
  {
    // A speaker sees only what they have left in the lists of the Training tab, until they unfold one. Kept on the
    // account, so that it is the same on every device.
    method: 'PUT',
    path: '/api/me/lists',
    access: 'user',
    handle: ({ user, data }) => {
      if (!['debates', 'materials'].includes(data.list) || typeof data.open !== 'boolean')
        throw bad('The request was not valid.');
      const others = user.open_lists.split(',').filter(name => name && name !== data.list);
      const open = data.open ? [...others, data.list] : others;
      run('UPDATE users SET open_lists = ? WHERE id = ?', open.join(), user.id);
      return {};
    },
  },
  {
    method: 'POST',
    path: '/api/me/confirm',
    access: 'user',
    handle: ({ user }) => {
      if (!smtp.on || !EMAIL.test(user.username)) throw bad('This site cannot send email to you.');
      if (user.verified) return {};
      tries.limit(
        'confirm|' + user.id,
        3,
        'Several links were sent already. Check your spam folder, or try again in 15 minutes.',
      );
      sendConfirm(user);
      return {};
    },
  },
  {
    method: 'DELETE',
    path: '/api/me/google',
    access: 'user',
    handle: ({ user }) => {
      // Without a password, the person could no longer sign in
      if (!user.password) throw bad('Set a password before you disconnect Google.');
      run('UPDATE users SET google_sub = NULL WHERE id = ?', user.id);
      return {};
    },
  },
  {
    method: 'POST',
    path: '/api/password',
    access: 'temp',
    handle: async ({ req, res, user, data }) => {
      const key = 'pw|' + user.id;
      tries.limit(key, 10, tries.WRONG_PASSWORDS);
      // An account made with Google has no password yet, so its first one needs no current password
      if (user.password && !(await checkPassword(typedPassword(data.current), user.password)))
        throw bad('The current password is wrong.');
      tries.clear(key);
      if (password(data.next) === data.current) throw bad('Choose a password different from the current one.');
      const hash = await hashPassword(data.next);
      tx(() => {
        run('UPDATE users SET password = ?, must_change = 0 WHERE id = ?', hash, user.id);
        endSessions(user.id);
        dropLinks(user.id, 'reset'); // an older reset link must not undo this
        startSession(req, res, user.id);
      });
      return {};
    },
  },
  {
    method: 'DELETE',
    path: '/api/me',
    access: 'user',
    handle: async ({ req, res, user, data }) => {
      const key = 'delete|' + user.id;
      tries.limit(key, 10, tries.WRONG_PASSWORDS);
      // The password, so that someone at an unlocked computer cannot do it. An account with only Google types its email instead.
      if (user.password) {
        if (!(await checkPassword(typedPassword(data.password), user.password))) throw bad('The password is wrong.');
      } else if (
        String(data.email ?? '')
          .trim()
          .toLowerCase() !== user.username.toLowerCase()
      )
        throw bad('Type the email address of your account.');
      tries.clear(key);
      if (isLastAdmin(user)) throw bad('You are the only admin. Make someone else an admin first.');
      deleteAccount(user.id);
      endSession(req, res);
      return {};
    },
  },
];

module.exports = { routes };
