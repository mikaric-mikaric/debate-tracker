'use strict';
// For a daily cron job: node remind.js
const { smtp, problems } = require('./lib/config');
const { remind } = require('./lib/mail/reminders');

problems.forEach(p => console.error(p));
remind().then(
  ({ sent, failed }) => {
    console.log(`${sent} reminder email${sent === 1 ? '' : 's'} sent.`);
    if (failed) console.error(`${failed} could not be sent. The reasons are above.`);
    if (!smtp.on) console.error('Email is not set up, so nothing can be sent. See Email in the README.');
    if (failed || !smtp.on) process.exitCode = 1; // so the cron job counts as failed
  },
  e => {
    console.error(e.message);
    process.exitCode = 1;
  },
);
