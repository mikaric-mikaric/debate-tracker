'use strict';
// The control panel: a test email, and downloading a backup
const { smtp } = require('../config');
const download = require('../backups/download');
const { bad, Fail } = require('../errors');
const { sendFromDisk, nameHeader } = require('../http/files');
const { send } = require('../mail/mail');
const Lang = require('../../public/lang.js');
const log = require('../util/log');

const routes = [
  {
    method: 'POST',
    path: '/api/admin/mail',
    access: 'admin',
    handle: async ({ user }) => {
      if (!smtp.on) throw bad('Email is not set up. The README explains how.');
      try {
        await send(
          user.username,
          Lang.text(user.lang || 'en', 'Test from Debate tracker'),
          Lang.text(user.lang || 'en', 'Email works. Password resets, confirmations and reminders can be sent.\n'),
        );
      } catch (e) {
        throw bad(`It did not work. ${e.message}`);
      }
      return {};
    },
  },
  // A backup with everything: POST starts it, GET says how far it is, and then the file can be downloaded
  {
    method: 'POST',
    path: '/api/admin/backup',
    access: 'admin',
    handle: () => {
      download.start();
      return download.look();
    },
  },
  { method: 'GET', path: '/api/admin/backup', access: 'admin', handle: () => download.look() },
  {
    method: 'GET',
    path: '/api/admin/backup/file',
    access: 'admin',
    handle: async ({ req, res, user }) => {
      const backup = download.ready();
      if (!backup) throw new Fail(404, 'This backup is no longer on the server. Make a new one.');
      await sendFromDisk(
        req,
        res,
        { path: backup.file, size: backup.size, code: backup.code },
        {
          'Content-Type': 'application/zip',
          'Cache-Control': 'no-store',
          'Content-Disposition': `attachment; ${nameHeader(backup.name)}`,
        },
      );
      if (!req.headers.range) log(`${user.username} downloaded a backup.`);
    },
  },
];

module.exports = { routes };
