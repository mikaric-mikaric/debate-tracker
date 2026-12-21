'use strict';
// What every part of the server uses: errors that become an answer to the browser, and checks of what people send
const crypto = require('node:crypto');
const { EMAIL } = require('../db');
const Lang = require('../public/lang.js');

class Fail extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const bad = m => new Fail(400, m);
const denied = () => new Fail(403, 'You do not have permission to do that.');
const missing = () => new Fail(404, 'Not found. It may have been deleted.');

/* ---------- input checks ---------- */
function text(v, label, max, required = true) {
  if (v == null) v = '';
  if (typeof v !== 'string') throw bad(`${label} is not valid.`);
  v = v.trim();
  if (required && !v) throw bad(`${label} is required.`);
  if (v.length > max) throw bad(`${label} is too long (${max} characters at most).`);
  return v;
}
function link(v, youtube) {
  v = text(v, 'Link', 2000);
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = 'https://' + v;
  let u;
  try {
    u = new URL(v);
  } catch {
    throw bad('Enter a valid web link.');
  }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) throw bad('Enter a valid web link.');
  if (youtube && !/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(u.hostname))
    throw bad('Enter a YouTube link.');
  return u.href;
}
function anyDate(v) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v),
    d = m && new Date(v + 'T00:00:00Z');
  if (!d || isNaN(d) || d.toISOString().slice(0, 10) !== v) throw bad('The date is not valid.');
  return v;
}
function date(v) {
  // not in the future, but one day ahead is allowed because of time zones
  if (new Date(anyDate(v) + 'T00:00:00Z') > Date.now() + 864e5) throw bad('The date is not valid.');
  return v;
}
function password(v) {
  if (typeof v !== 'string' || v.length < 10) throw bad('The new password needs at least 10 characters.');
  if (v.length > 200) throw bad('The new password is too long.');
  return v;
}
const email = v => {
  v = text(v, 'Email', 254).toLowerCase();
  if (!EMAIL.test(v)) throw bad('Enter a valid email address.');
  return v;
};
const role = v => {
  if (!['admin', 'coach', 'speaker'].includes(v)) throw bad('Choose a role.');
  return v;
};
const langOf = v => (Lang.LIST.includes(v) ? v : '');
const idOf = v => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 1) throw bad('Choose a person or team from the list.');
  return n;
};
const sha = t => crypto.createHash('sha256').update(t).digest('hex');

module.exports = { Fail, bad, denied, missing, text, link, anyDate, date, password, email, role, langOf, idOf, sha };
