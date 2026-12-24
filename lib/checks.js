'use strict';
// Checks of what people send. Each gives the clean value, or stops the request with a sentence that says what is wrong.
const { EMAIL } = require('./config');
const { bad } = require('./errors');
const { SHARE } = require('../public/rules.js');
const Lang = require('../public/lang.js');
const { DAY } = require('./util/days');

function text(v, label, max, required = true) {
  if (v == null) v = '';
  if (typeof v !== 'string') throw bad(`${label} is not valid.`);
  v = v.trim();
  if (required && !v) throw bad(`${label} is required.`);
  if (v.length > max) throw bad(`${label} is too long (${max} characters at most).`);
  return v;
}
// What people type, each with its label and longest length, so every route uses the same limits.
// FIELD.motion(v) requires it; FIELD.motion.optional(v) allows it to be empty.
const field = (label, max) => Object.assign(v => text(v, label, max), { optional: v => text(v, label, max, false) });
const FIELD = {
  name: field('Name', 100), // a person's name
  teamName: field('Team name', 80),
  skill: field('Skill', 200),
  note: field('Note', 1000), // on a skill level
  motion: field('Motion', 1000),
  speechTitle: field('Title', 1000), // of a speech uploaded without an account; kept as its motion
  comment: field('Comment', 5000),
  tournament: field('Tournament', 200),
  selfNote: field('Self-study notes', 20000),
  coachNote: field('Coach feedback', 20000),
  transcript: field('Transcript', 200000),
  profile: field('Name or link', 300), // a Debate Directory profile
  refTitle: field('Title', 200), // of a reference file
  refNote: field('Description', 2000),
  visitorName: field('Your name', 60), // a guest commenting on a shared speech
  info: field('Info slide', 3000), // of a motion in the motion bank
  source: field('Source', 200), // where a motion was set, such as a tournament and round
};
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
// A moment that someone chose, in milliseconds, from the year 2000 to 10 years ahead. Empty gives null.
function moment(v) {
  if (v == null || v === '') return null;
  if (!Number.isSafeInteger(v) || v < 946684800000 || v > Date.now() + 10 * 365 * DAY)
    throw bad('The date is not valid.');
  return v;
}
// Who can see something outside the team: '' (nobody), 'public' (anyone with the link) or 'users' (people signed in here)
const shareOf = v => {
  v = v ?? '';
  if (!SHARE.includes(v)) throw bad('Choose who can see it.');
  return v;
};
// A password someone types to prove who they are. Its rules are not checked here, because the answer is only right or wrong.
const typedPassword = v => (typeof v === 'string' ? v.slice(0, 200) : '');

module.exports = {
  text,
  FIELD,
  link,
  anyDate,
  date,
  moment,
  password,
  typedPassword,
  email,
  role,
  langOf,
  idOf,
  shareOf,
};
