'use strict';
// Every setting of the app, read once from the environment and the optional .env file. The README lists them all.
// Nothing else in the code reads process.env, so this file shows everything that can be set.
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');

const ROOT = path.join(__dirname, '..');
const file = path.join(ROOT, '.env');
try {
  process.loadEnvFile(file);
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
  // Node gives the same error for a file that exists but may not be read
  if (fs.existsSync(file))
    console.error(
      'The .env file could not be read, so its settings are ignored. Let the user that runs this app read it.',
    );
}
process.umask(0o077); // files that the app writes are readable by this user only

const env = process.env;
const text = name => (env[name] || '').trim();
const siteAddress = text('BASE_URL').replace(/\/+$/, '');
const BASE_URL = /^https?:\/\//.test(siteAddress) && URL.canParse(siteAddress) ? siteAddress : ''; // for links in emails and Google sign-in

const EMAIL = /^[^\s@<>()",;:]+@(?:[^\s@<>()",;:.]+\.)+[^\s@<>()",;:.]+$/; // what counts as an email address

/* ---------- Google sign-in ---------- */
const google = {
  id: text('GOOGLE_CLIENT_ID'),
  secret: text('GOOGLE_CLIENT_SECRET'),
  tokenUrl: env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token', // changes only in tests
};
google.on = !!(google.id && google.secret && /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(BASE_URL));

/* ---------- email ---------- */
const smtp = {
  host: text('SMTP_HOST'),
  port: Number(env.SMTP_PORT || 465),
  user: env.SMTP_USER || '',
  pass: env.SMTP_PASS || '',
  from: text('MAIL_FROM') || text('SMTP_USER'),
  maxPerHour: Number(env.SMTP_MAX_PER_HOUR) || 200,
};
smtp.on = !!(smtp.host && EMAIL.test(smtp.from) && BASE_URL);

/* ---------- speech transcription ---------- */
const venv = ['bin/python', 'Scripts/python.exe'].map(f => path.join(ROOT, 'venv', f)).find(f => fs.existsSync(f));
const transcribe = {
  on: env.TRANSCRIBE !== 'off',
  python: env.TRANSCRIBE_PYTHON || venv || 'python3',
  // How long a recording may take to start arriving; shorter in tests. As long as an upload may take (see http/server.js),
  // because web servers in front of the app often collect the whole file before they pass on its first byte.
  uploadWait: Number(env.UPLOAD_WAIT_MS) || 60 * 60e3,
  // How long a guest's speech keeps its place in line when its recording does not start to arrive and the page does not say
  // that it is still sending. The page says so every 20 seconds, but browsers let a page in the background do it once a minute.
  guestWait: Number(env.GUEST_WAIT_MS) || 90e3,
};

// Settings that are wrong or only half filled in, so the feature stays off. server.js writes them to the server log.
const problems = [];
if (siteAddress && !BASE_URL)
  problems.push('BASE_URL is ignored. It must be a whole address, such as https://debate.example.com.');
if (smtp.host && !smtp.on)
  problems.push('Email is off. It needs SMTP_HOST, MAIL_FROM (an email address) and BASE_URL.');
if ((google.id || google.secret) && !google.on)
  problems.push(
    'Google sign-in is off. It needs GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and BASE_URL, and BASE_URL must start with https:// (http:// works only for localhost).',
  );

/* ---------- for a backup (backups/process/everything.js) ---------- */
// The settings that a new server needs too, and those that belong to this server. ADMIN_EMAIL and ADMIN_PASSWORD are in
// neither list: they only make the first admin of a site without accounts. A test compares these with docs/hosting.md.
const OF_THE_SITE =
    'BASE_URL SITE_OWNER CONTACT_EMAIL GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASS SMTP_MAX_PER_HOUR MAIL_FROM TRANSCRIBE TRANSCRIBE_MODEL TRANSCRIBE_MAX_MINUTES DIRECTORY BACKUP TRUST_PROXY TZ'.split(
      ' ',
    ),
  OF_THE_SERVER = 'PORT HOST DATA_DIR BACKUP_DIR TRANSCRIBE_PYTHON'.split(' '),
  FIRST_ADMIN = ['ADMIN_EMAIL', 'ADMIN_PASSWORD'];
// { site, server }, each a list of [name, value] with only what is set. What else is in the .env file counts as the site's.
function settingsToKeep() {
  const inFile = fs.existsSync(file) ? Object.keys(parseEnv(fs.readFileSync(file, 'utf8'))) : [],
    more = inFile.filter(name => ![...OF_THE_SITE, ...OF_THE_SERVER, ...FIRST_ADMIN].includes(name));
  const set = names => names.filter(name => env[name]).map(name => [name, env[name]]);
  return { site: set([...OF_THE_SITE, ...more]), server: set(OF_THE_SERVER) };
}

module.exports = {
  ROOT,
  EMAIL,
  PORT: Number(env.PORT || 3000),
  HOST: env.HOST || '127.0.0.1',
  BASE_URL, // or '' when it is not set
  problems,
  TRUST_PROXY: Number(env.TRUST_PROXY) || 0, // how many web servers are in front of this one
  DATA_DIR: env.DATA_DIR || path.join(ROOT, 'data'),
  BACKUP_DIR: env.BACKUP_DIR || path.join(ROOT, 'backups'),
  backups: env.BACKUP !== 'off',
  directory: {
    on: env.DIRECTORY !== 'off',
    url: env.DIRECTORY_URL || 'https://debatedirectory.com', // changes only in tests
  },
  google,
  smtp,
  transcribe,
  owner: text('SITE_OWNER'),
  contact: text('CONTACT_EMAIL'),
  firstAdmin: { email: text('ADMIN_EMAIL').toLowerCase(), password: env.ADMIN_PASSWORD || '' },
  settingsToKeep,
  bodyTime: Number(env.BODY_TIME_MS) || 60e3, // how long the text of a request may take to arrive (long texts get 5 times as much); shorter in tests
};
