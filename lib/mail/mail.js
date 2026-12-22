'use strict';
// Sends plain-text email through your own mailbox. Off until SMTP_HOST, MAIL_FROM and BASE_URL are set.
const { EMAIL, smtp } = require('../config');
const Lang = require('../../public/lang.js');
const { limiter } = require('../util/limiter');
const log = require('../util/log');
const { deliver } = require('./smtp');

// Protects your mailbox if something goes wrong. Reminders may use three quarters, so password resets always have room.
const MAX_REMINDERS = Math.floor(smtp.maxPerHour * 0.75);
let sent = []; // when each email of the last hour went out
const turn = limiter(3); // many mailboxes refuse more connections than a few at the same time

async function send(to, subject, body, reminder = false) {
  if (!smtp.on) throw new Error('Email is not set up.');
  if (!EMAIL.test(to)) throw new Error('That is not an email address.');
  sent = sent.filter(t => t > Date.now() - 3600e3);
  if (sent.length >= (reminder ? MAX_REMINDERS : smtp.maxPerHour))
    throw Object.assign(new Error(`Not sent, because ${sent.length} emails went out in the last hour.`), {
      full: true,
    });
  sent.push(Date.now());
  await turn(() => deliver(to, subject, body));
}
// An email in the person's language. Nobody waits for it, so a problem goes to the server log.
const post = (user, subject, body, ...args) =>
  send(user.username, Lang.text(user.lang || 'en', subject), Lang.text(user.lang || 'en', body, args)).catch(e =>
    log('An email was not sent:', e.message),
  );

module.exports = { send, post };
