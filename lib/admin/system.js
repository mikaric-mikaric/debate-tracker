'use strict';
// The control panel: a test email, and downloading a backup
const fs = require('node:fs');
const { smtp } = require('../config');
const { bad } = require('../errors');
const backups = require('../backups/backups');
const { sendFromDisk } = require('../http/files');
const { send } = require('../mail/mail');
const Lang = require('../../public/lang.js');
const { serverDay } = require('../util/days');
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
  // A fresh copy of the whole database, to keep away from this server
  {
    method: 'GET',
    path: '/api/admin/backup',
    access: 'admin',
    handle: async ({ req, res, user }) => {
      // Nothing is sent until the copy is ready, which may first wait for the daily one. Without this, the connection
      // would be closed after 2 quiet minutes (see http/server.js).
      req.setTimeout(2 * backups.LONGEST);
      const file = await backups.fresh(),
        time = new Date().toTimeString().slice(0, 5).replace(':', '');
      try {
        await sendFromDisk(
          req,
          res,
          { path: file, size: fs.statSync(file).size },
          {
            'Content-Type': 'application/octet-stream',
            'Cache-Control': 'no-store',
            'Content-Disposition': `attachment; filename="tracker-${serverDay()}-${time}.db"`,
          },
        );
        log(`${user.username} downloaded a backup.`);
      } finally {
        fs.rmSync(file, { force: true });
      }
    },
  },
];

module.exports = { routes };
