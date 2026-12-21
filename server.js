'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { fork, spawn } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { DATA_DIR, EMAIL, log, words, get, all, run, tx, hashPassword, checkPassword, tempPassword } = require('./db');
const mail = require('./mail');
const reminders = require('./reminders');
const backup = require('./backup');
const Lang = require('./public/lang.js');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const TRUST_PROXY = Number(process.env.TRUST_PROXY) || 0; // how many web servers are in front of this one
const SESSION_DAYS = 30;
const GOOGLE = { id: process.env.GOOGLE_CLIENT_ID || '', secret: process.env.GOOGLE_CLIENT_SECRET || '', base: (process.env.BASE_URL || '').replace(/\/+$/, ''),
  token: process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token' }; // the token address changes only in tests
const googleOn = !!(GOOGLE.id && GOOGLE.secret && /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(GOOGLE.base));
if ((GOOGLE.id || GOOGLE.secret) && !googleOn) console.error('Google sign-in is off. It needs GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and BASE_URL, and BASE_URL must start with https:// (http:// works only for localhost).');

class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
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
  let u; try { u = new URL(v); } catch { throw bad('Enter a valid web link.'); }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) throw bad('Enter a valid web link.');
  if (youtube && !/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(u.hostname)) throw bad('Enter a YouTube link.');
  return u.href;
}
function anyDate(v) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v), d = m && new Date(v + 'T00:00:00Z');
  if (!d || isNaN(d) || d.toISOString().slice(0, 10) !== v) throw bad('The date is not valid.');
  return v;
}
function date(v) { // not in the future, but one day ahead is allowed because of time zones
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
const role = v => { if (!['admin', 'coach', 'speaker'].includes(v)) throw bad('Choose a role.'); return v; };
const langOf = v => Lang.LIST.includes(v) ? v : '';
const idOf = v => { const n = Number(v); if (!Number.isSafeInteger(n) || n < 1) throw bad('Choose a person or team from the list.'); return n; };

/* ---------- sessions ---------- */
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const cookieOf = (req, name = 'sid') => new RegExp(`(?:^|;\\s*)${name}=([\\w.-]+)`).exec(req.headers.cookie || '')?.[1];
function currentUser(req) {
  const t = cookieOf(req);
  return t && get('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires > ?', sha(t), Date.now());
}
function setCookie(req, res, value, seconds, name = 'sid', rules = 'Path=/; SameSite=Strict') {
  const secure = req.socket.encrypted || GOOGLE.base.startsWith('https://') || /^https/.test(req.headers['x-forwarded-proto'] || '');
  res.appendHeader('Set-Cookie', `${name}=${value}; ${rules}; HttpOnly; Max-Age=${seconds}${secure ? '; Secure' : ''}`);
}
function startSession(req, res, userId) {
  const t = crypto.randomBytes(32).toString('base64url');
  run('INSERT INTO sessions VALUES (?, ?, ?)', sha(t), userId, Date.now() + SESSION_DAYS * 864e5);
  setCookie(req, res, t, SESSION_DAYS * 86400);
}
// Each web server adds the address it saw to the end of the list. Anything before that can be made up by the visitor.
const ipOf = req => (TRUST_PROXY > 0 && (req.headers['x-forwarded-for'] || '').split(',').at(-TRUST_PROXY)?.trim()) || req.socket.remoteAddress;

// At most 10 wrong passwords per address and email in 15 minutes
const tries = new Map(), WINDOW = 15 * 60e3;
const attempts = k => { const e = tries.get(k); return e && e.until > Date.now() ? e.n : 0; };
const addAttempt = k => tries.set(k, { n: attempts(k) + 1, until: Date.now() + WINDOW });
setInterval(() => {
  for (const m of [tries, pending]) for (const [k, e] of m) if (e.until < Date.now()) m.delete(k);
  run('DELETE FROM sessions WHERE expires < ?', Date.now()); run('DELETE FROM email_links WHERE expires < ?', Date.now());
  dropStale();
}, WINDOW).unref();

/* ---------- links sent by email ---------- */
// The database keeps only a hash of each link. The link has the token after #, so it does not end up in server logs.
function emailLink(user, kind, hours) {
  const t = crypto.randomBytes(32).toString('base64url');
  run('DELETE FROM email_links WHERE user_id = ? AND kind = ?', user.id, kind);
  run('INSERT INTO email_links VALUES (?, ?, ?, ?, ?)', sha(t), user.id, kind, user.username, Date.now() + hours * 3600e3);
  return `${mail.base}/#${kind}-${t}`;
}
function linkUser(b, kind) {
  const l = typeof b.token === 'string' && get('SELECT * FROM email_links WHERE token_hash = ? AND kind = ? AND expires > ?', sha(b.token), kind, Date.now());
  const u = l && get('SELECT * FROM users WHERE id = ? AND username = ?', l.user_id, l.email); // not if the address was changed since
  if (!u) throw new Fail(410, 'This link has expired or was already used. Ask for a new one.');
  return u;
}
const post = (u, subject, body, ...args) => mail.send(u.username, Lang.text(u.lang || 'en', subject), Lang.text(u.lang || 'en', body, args)).catch(e => log('An email was not sent:', e.message)); // nobody waits for it
function sendConfirm(u) {
  if (!mail.on || u.verified || !EMAIL.test(u.username)) return;
  post(u, 'Confirm your email for Debate tracker', 'Hi {0},\n\nOpen this link to confirm that this is your email address:\n\n{1}\n\nIt works for 3 days. If you did not create an account on Debate tracker, ignore this email and do not open the link.\n', u.name, emailLink(u, 'confirm', 72));
}

/* ---------- Google sign-in ---------- */
const pending = new Map(); // Google accounts that still need a role, or the password of an existing account
const OAUTH = 'Path=/auth/google; SameSite=Lax'; // Lax, because the person comes back here from Google
function redirect(res, to) { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); res.end(); }
function googleStart(req, res) {
  const [state, nonce, verifier] = [0, 0, 0].map(() => crypto.randomBytes(32).toString('base64url'));
  setCookie(req, res, [state, nonce, verifier].join('.'), 600, 'gstate', OAUTH);
  redirect(res, 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: GOOGLE.id, redirect_uri: GOOGLE.base + '/auth/google/callback', response_type: 'code', scope: 'openid email profile', prompt: 'select_account',
    state, nonce, code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' }));
}
async function googleCallback(req, res) {
  const q = new URL(req.url, 'http://x').searchParams, [state, nonce, verifier] = (cookieOf(req, 'gstate') || '').split('.');
  setCookie(req, res, '', 0, 'gstate', OAUTH);
  if (!verifier || q.get('state') !== state) return redirect(res, '/#google-failed'); // the sign-in must have started in this browser
  if (q.get('error')) return redirect(res, '/#google-cancelled');
  let c;
  try {
    const r = await fetch(GOOGLE.token, { method: 'POST', signal: AbortSignal.timeout(10000), body: new URLSearchParams({
      code: q.get('code') || '', client_id: GOOGLE.id, client_secret: GOOGLE.secret, redirect_uri: GOOGLE.base + '/auth/google/callback', grant_type: 'authorization_code', code_verifier: verifier }) });
    const j = await r.json();
    if (!r.ok) throw new Error(`Google answered ${r.status}: ${j.error || ''} ${j.error_description || ''}`);
    // The token comes straight from Google over HTTPS, so its content can be read after these checks
    c = JSON.parse(Buffer.from(j.id_token.split('.')[1], 'base64url').toString());
    if (!['https://accounts.google.com', 'accounts.google.com'].includes(c.iss) || c.aud !== GOOGLE.id || !(c.exp * 1000 > Date.now()) || c.nonce !== nonce || typeof c.sub !== 'string' || !c.sub) throw new Error('Google sent a token that did not pass the checks.');
  } catch (e) { log('Google sign-in failed:', e.message); return redirect(res, '/#google-failed'); }
  const u = get('SELECT * FROM users WHERE google_sub = ?', c.sub);
  if (u) { startSession(req, res, u.id); return redirect(res, '/'); }
  const address = String(c.email || '').toLowerCase();
  if (c.email_verified !== true || !EMAIL.test(address)) return redirect(res, '/#google-failed');
  if (pending.size > 10000) return redirect(res, '/#google-failed');
  const t = crypto.randomBytes(32).toString('base64url');
  pending.set(sha(t), { sub: c.sub, email: address, name: String(c.name || '').slice(0, 100), until: Date.now() + WINDOW });
  setCookie(req, res, t, WINDOW / 1000, 'gnew');
  redirect(res, '/#google');
}
function pendingOf(req) {
  const t = cookieOf(req, 'gnew'), p = t && pending.get(sha(t));
  if (!p || p.until < Date.now()) throw new Fail(410, 'This Google sign-in has expired. Start again.');
  return p;
}

/* ---------- Debate Directory records ---------- */
const directoryOn = process.env.DIRECTORY !== 'off';
let looking = false, again = false, lookupFailed = false;
function lookUp() { // one lookup at a time; directory.js finds out by itself who is waiting for a record
  if (!directoryOn) return;
  if (looking) { again = true; return; }
  looking = true;
  const done = code => { if (!looking) return; looking = false; lookupFailed = code !== 0;
    if (lookupFailed) run('UPDATE directory_records SET refresh = 2 WHERE refresh = 1'); // the saved record stays
    if (again) { again = false; lookUp(); } };
  fork(path.join(__dirname, 'directory.js')).on('exit', done).on('error', () => done(1));
}
const forget = id => { run('DELETE FROM directory_records WHERE user_id = ?', id); lookUp(); };
function recordOf(id) {
  const r = get('SELECT json, refresh FROM directory_records WHERE user_id = ?', id);
  return r ? { ...JSON.parse(r.json), update: ['', 'running', 'failed'][r.refresh] } : { status: lookupFailed && !looking ? 'failed' : 'pending' };
}
function directoryChoice(b) {
  if (b.choice === 'auto') return null;
  if (b.choice === 'off') return 'off';
  const v = text(b.value, 'Name or link', 300), m = /debatedirectory\.com\/debaters\/(\d{1,9})(?:\/([a-z0-9-]*))?/i.exec(v);
  if (m) return `id:${Number(m[1])}:${(m[2] || '').toLowerCase()}`;
  if (/[/:]/.test(v)) throw bad('Enter a name, or a link such as debatedirectory.com/debaters/123/name.');
  return 'name:' + v;
}

/* ---------- speech transcription ---------- */
const AUDIO = path.join(DATA_DIR, 'uploads'), audioOf = id => path.join(AUDIO, String(id));
const MAX_UPLOAD = 200 * 1024 * 1024, WAITING = 5; // per file, and per speaker
const LANGUAGES = ['', 'en', 'hr', 'bs', 'sr', 'sl', 'mk', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'cs', 'sk', 'hu', 'ro', 'bg', 'el', 'tr', 'ru', 'uk', 'ar', 'he', 'hi', 'id', 'ja', 'ko', 'zh'];
const PYTHON = process.env.TRANSCRIBE_PYTHON || [path.join(__dirname, 'venv', 'bin', 'python'), path.join(__dirname, 'venv', 'Scripts', 'python.exe')].find(f => fs.existsSync(f)) || 'python3';
const receiving = new Set(); // uploads in progress
const UPLOAD_WAIT = Number(process.env.UPLOAD_WAIT_MS) || 10 * 60e3, expected = new Map(); // speeches whose recording has not started to arrive, and since when
let speechOn = false, speechJob = null, stopping = false; // speechJob: { id, progress, child }
const transcriber = (args, stdio) => spawn(PYTHON, [path.join(__dirname, 'transcribe.py'), ...args], { env: { ...process.env, DATA_DIR }, stdio });
const dropAudio = id => fs.rmSync(audioOf(id), { force: true });
function dropStale() { // the page was closed before it sent the recording
  for (const [id, since] of expected) if (since < Date.now() - UPLOAD_WAIT) { expected.delete(id); run("DELETE FROM speeches WHERE id = ? AND status = 'uploading'", id); }
}
// For speeches whose row is already deleted: stop the work and remove the recording. An upload in progress ends by itself.
function stopSpeeches(ids) {
  for (const id of ids) { expected.delete(id); if (speechJob?.id === id) speechJob.child.kill('SIGKILL'); else if (!receiving.has(id)) dropAudio(id); }
}
const unfinished = id => all("SELECT id, user_id FROM speeches WHERE user_id = ? AND status IN ('uploading','queued','running')", id);
function deleteTeam(id) { run('DELETE FROM teams WHERE id = ?', id); return {}; } // speeches belong to the speakers, so they stay
function startSpeech() {
  if (process.env.TRANSCRIBE === 'off') return;
  fs.mkdirSync(AUDIO, { recursive: true });
  // Tidy up after a restart: unfinished uploads are lost, unfinished transcriptions start again
  run("DELETE FROM speeches WHERE status = 'uploading'"); run("UPDATE speeches SET status = 'queued' WHERE status = 'running'");
  for (const f of fs.readdirSync(AUDIO)) if (!get("SELECT 1 x FROM speeches WHERE id = ? AND status = 'queued'", Number(f) || 0)) dropAudio(f);
  const ready = ok => { speechOn = ok; if (ok) nextSpeech(); else console.log('Speech transcription is off, because its Python package is not installed. See the README.'); };
  transcriber(['--check'], 'ignore').on('error', () => ready(false)).on('exit', code => ready(code === 0));
}
function nextSpeech() { // one at a time, because each uses all processor cores
  if (!speechOn || speechJob) return;
  const s = get("SELECT * FROM speeches WHERE status = 'queued' ORDER BY id LIMIT 1");
  if (!s) return;
  run("UPDATE speeches SET status = 'running' WHERE id = ?", s.id);
  const child = transcriber([audioOf(s.id), ...(s.language ? [s.language] : [])], ['ignore', 'pipe', 'inherit']), job = speechJob = { id: s.id, progress: 0, child };
  let rest = '', result = {}, closed = false;
  child.stdout.setEncoding('utf8').on('data', d => {
    const lines = (rest + d).split('\n'); rest = lines.pop();
    for (const l of lines) { let j; try { j = JSON.parse(l); } catch { continue; } if (j.progress != null) job.progress = j.progress; else result = j; }
  });
  const limit = setTimeout(() => child.kill('SIGKILL'), 3 * 3600e3);
  const finish = () => {
    if (stopping) return; // the recording stays, and the transcription starts again after the restart
    dropAudio(s.id);
    if (result.text) run("UPDATE speeches SET status = 'done', transcript = ?, words = ?, seconds = ?, language = ? WHERE id = ?", result.text, words(result.text), result.seconds, result.language || s.language, s.id);
    else run("UPDATE speeches SET status = 'failed', error = ? WHERE id = ?", result.error || 'The transcription stopped unexpectedly. Upload the recording again, or ask an admin to check the server log.', s.id);
    speechJob = null; nextSpeech();
  };
  // When the whole app is stopped, this child can end a moment before the stop signal reaches us. So without a result, wait for that first.
  const ended = () => { if (closed) return; closed = true; clearTimeout(limit); if (result.text || result.error) finish(); else setTimeout(finish, 500); };
  child.on('close', ended).on('error', ended);
}
// One speech in a list. may and notes are worked out beforehand, so a long list does not ask the database again for each speech.
const speechView = (s, may, notes = { comments: 0, rev: '0:0' }) => ({ id: s.id, user: s.user_id, uploaded: s.uploaded, tournament: s.tournament, tdate: s.tournament_date, round: s.round, position: s.position,
  result: s.result, points: s.points, motion: s.motion, language: s.language, status: s.status, error: s.error, seconds: s.seconds, words: s.words, may, ...notes,
  ...(speechJob?.id === s.id ? { progress: speechJob.progress } : {}) });
const notesOf = id => get("SELECT count(*) comments, count(*) || ':' || coalesce(max(changed), 0) rev FROM comments WHERE speech_id = ?", id);
// Everything a list shows, without the transcripts and notes, which can be long
const LISTED = 'id, user_id, uploaded, tournament, tournament_date, round, position, result, points, motion, language, status, error, seconds, words';

// Speech details. Rounds 1 to 9 are placed 1st to 4th; any other round is an outround, where a team advances or is eliminated.
const ROUNDS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'OF', 'QF', 'SF', 'GF', 'ESLQF', 'ESLSF', 'ESLF', 'EFLSF', 'EFLF', 'NSF', 'NF'];
const POSITIONS = ['PM', 'DPM', 'LO', 'DLO', 'GM', 'GW', 'OM', 'OW'];
const resultsFor = round => !round ? [] : /^[1-9]$/.test(round) ? ['1', '2', '3', '4'] : ['advanced', 'eliminated'];
function speechDetails(b) { // all optional
  const pick = (v, list, message) => { v = v ?? ''; if (v !== '' && !list.includes(v)) throw bad(message); return v; };
  const round = pick(b.round, ROUNDS, 'Choose a round from the list.');
  if (b.result && !round) throw bad('Choose the round before the result.');
  const p = b.points ?? '';
  if (p !== '' && !(Number.isInteger(Number(p)) && Number(p) >= 50 && Number(p) <= 100)) throw bad('Speaker points must be a whole number from 50 to 100.');
  return { tournament: text(b.tournament, 'Tournament', 120, false), tournament_date: b.tdate ? anyDate(b.tdate) : '', round,
    position: pick(b.position, POSITIONS, 'Choose a position from the list.'), result: pick(b.result, resultsFor(round), 'Choose a result from the list.'),
    points: p === '' ? null : Number(p), motion: text(b.motion, 'Motion', 1000, false) };
}

// A speech belongs to its speaker. They, their current partners and coaches, and admins read it.
// The speaker and their coaches change its details; the speaker writes the self-study note, the coach the feedback.
const coachOf = (user, owner) => !!get('SELECT 1 x FROM teams t JOIN team_speakers s ON s.team_id = t.id WHERE t.coach_id = ? AND s.user_id = ?', user.id, owner);
const partnerOf = (user, owner) => !!get('SELECT 1 x FROM team_speakers a JOIN team_speakers b ON b.team_id = a.team_id WHERE a.user_id = ? AND b.user_id = ?', user.id, owner);
function mayOn(user, owner) {
  const admin = user.role === 'admin', own = user.id === owner, coach = coachOf(user, owner);
  return { read: admin || own || coach || partnerOf(user, owner), details: admin || own || coach, self: admin || own, coach: admin || coach, owner: admin || own };
}
function speechOf(user, id, need = 'read') {
  const s = get('SELECT * FROM speeches WHERE id = ?', idOf(id));
  if (!s) throw missing();
  const may = mayOn(user, s.user_id);
  if (!may.read) throw missing();
  if (!may[need]) throw denied();
  return s;
}

function ownComment(user, id) {
  const c = get('SELECT * FROM comments WHERE id = ?', idOf(id));
  if (!c) throw missing();
  speechOf(user, c.speech_id);
  if (c.user_id !== user.id && user.role !== 'admin') throw denied();
  return c;
}

/* ---------- permissions ---------- */
const isSpeaker = (teamId, userId) => !!get('SELECT 1 x FROM team_speakers WHERE team_id = ? AND user_id = ?', teamId, userId);
function teamFor(user, id) {
  const t = get('SELECT * FROM teams WHERE id = ?', idOf(id));
  if (!t || !(user.role === 'admin' || t.coach_id === user.id || isSpeaker(t.id, user.id))) throw missing();
  return t;
}
const manages = (user, team) => user.role === 'admin' || (user.role === 'coach' && team.coach_id === user.id);
function managed(user, id) { const t = teamFor(user, id); if (!manages(user, t)) throw denied(); return t; }
function row(table, user, id) { // table is always a fixed name from this file
  const r = get(`SELECT * FROM ${table} WHERE id = ?`, idOf(id));
  if (!r) throw missing();
  return [r, teamFor(user, r.team_id)];
}
function targetTeams(user, list) {
  if (!Array.isArray(list) || !list.length || list.length > 200) throw bad('Choose at least one team.');
  return [...new Set(list.map(idOf))].map(id => managed(user, id));
}

/* ---------- views ---------- */
const people = (t, emails) => ({
  id: t.id, name: t.name,
  coach: get('SELECT id, name FROM users WHERE id = ?', t.coach_id),
  speakers: all('SELECT u.id, u.name, u.username email FROM team_speakers s JOIN users u ON u.id = s.user_id WHERE s.team_id = ? ORDER BY s.slot', t.id)
    .map(s => emails ? s : { id: s.id, name: s.name }), // only the coach and admins see email addresses
});
const myTeams = u => (u.role === 'admin' ? all('SELECT * FROM teams ORDER BY name')
  : all('SELECT * FROM teams WHERE coach_id = ? OR id IN (SELECT team_id FROM team_speakers WHERE user_id = ?) ORDER BY name', u.id, u.id))
  .map(t => ({ ...people(t, manages(u, t)), manage: manages(u, t) }));
const publicUser = u => ({ id: u.id, email: u.username, name: u.name, role: u.role, mustChange: !!u.must_change, hasPassword: !!u.password, google: !!u.google_sub, verified: !!u.verified, reminders: !!u.reminders, lang: u.lang });
function teamView(user, t) {
  const levels = all('SELECT l.* FROM skill_levels l JOIN skills s ON s.id = l.skill_id WHERE s.team_id = ?', t.id);
  const done = all('SELECT c.* FROM completions c JOIN items i ON i.id = c.item_id WHERE i.team_id = ?', t.id);
  const group = (rows, key, val) => { const m = {}; for (const r of rows) (m[r[key]] ??= {})[r.user_id] = val(r); return m; };
  const L = group(levels, 'skill_id', r => ({ level: r.level, note: r.note })), D = group(done, 'item_id', r => r.date);
  const items = all('SELECT * FROM items WHERE team_id = ? ORDER BY id DESC', t.id).map(i => ({ ...i, done: D[i.id] || {} }));
  return {
    ...people(t, manages(user, t)), manage: manages(user, t),
    skills: all('SELECT id, name FROM skills WHERE team_id = ? ORDER BY id', t.id).map(s => ({ ...s, levels: L[s.id] || {} })),
    records: directoryOn ? Object.fromEntries(people(t).speakers.map(s => [s.id, recordOf(s.id)])) : null,
    debates: items.filter(i => i.kind === 'debate'), materials: items.filter(i => i.kind === 'material'),
  };
}

/* ---------- team and account helpers ---------- */
function saveTeam(id, b) {
  const name = text(b.name, 'Team name', 80), coach = idOf(b.coach), s = [idOf(b.speaker1), idOf(b.speaker2)];
  if (s[0] === s[1]) throw bad('Choose two different speakers.');
  if (!['coach', 'admin'].includes(get('SELECT role FROM users WHERE id = ?', coach)?.role)) throw bad('The coach must have the coach or admin role.');
  for (const x of s) if (get('SELECT role FROM users WHERE id = ?', x)?.role !== 'speaker') throw bad('Both speakers must have the speaker role.');
  if (get('SELECT 1 x FROM teams WHERE name = ? COLLATE NOCASE AND coach_id = ? AND id <> ?', name, coach, id || 0)) throw bad('This coach already has a team with that name.');
  const saved = tx(() => {
    if (id) run('UPDATE teams SET name = ?, coach_id = ? WHERE id = ?', name, coach, id);
    else id = Number(run('INSERT INTO teams (name, coach_id) VALUES (?, ?)', name, coach).lastInsertRowid);
    run('DELETE FROM team_speakers WHERE team_id = ?', id);
    s.forEach((x, i) => run('INSERT INTO team_speakers VALUES (?, ?, ?)', id, i + 1, x));
    return { id };
  });
  return saved;
}
// Coaches name their pupils by exact email, so they cannot browse everyone's accounts
function coachTeam(user, b, team) {
  const key = 'find|' + user.id;
  const find = v => {
    if (attempts(key) >= 30) throw new Fail(429, 'Too many emails without an account. Try again in 15 minutes.');
    const e = email(v), u = get("SELECT id, verified FROM users WHERE username = ? AND role = 'speaker'", e);
    if (!u) { addAttempt(key); throw bad(`No speaker account uses ${e}. Ask them to sign up as a speaker first.`); }
    if (mail.on && !u.verified && !(team && isSpeaker(team.id, u.id))) throw bad(`${e} is not confirmed yet. Ask them to open the link in the email they got, or to sign in and ask for a new one.`);
    return u.id;
  };
  return { name: text(b.name, 'Team name', 80), coach: user.id, speaker1: find(b.email1), speaker2: find(b.email2) };
}
// Admins choose each speaker from the list or type their email. Unlike coaches, they may add speakers who have not confirmed their address yet.
function adminTeam(b) {
  const speaker = v => {
    if (typeof v !== 'string' || !v.includes('@')) return v;
    const e = email(v), u = get("SELECT id FROM users WHERE username = ? AND role = 'speaker'", e);
    if (!u) throw bad(`No speaker account uses ${e}. Ask them to sign up as a speaker first.`);
    return u.id;
  };
  return { ...b, speaker1: speaker(b.speaker1), speaker2: speaker(b.speaker2) };
}
const coachOnly = user => { if (user.role !== 'coach') throw denied(); };
const teamsOf = id => all('SELECT name FROM teams WHERE coach_id = ? OR id IN (SELECT team_id FROM team_speakers WHERE user_id = ?) ORDER BY name', id, id).map(t => t.name);
const lastAdmin = u => u.role === 'admin' && get("SELECT count(*) n FROM users WHERE role = 'admin'").n === 1;
function userRow(id) { const u = get('SELECT * FROM users WHERE id = ?', idOf(id)); if (!u) throw missing(); return u; }
function freeEmail(e, id) { if (get('SELECT 1 x FROM users WHERE username = ? AND id <> ?', e, id)) throw bad('An account with that email already exists.'); return e; }
function itemFields(kind, b) {
  return [link(b.link, kind === 'debate'), kind === 'debate' ? text(b.motion, 'Motion', 1000) : '', text(b.comment, 'Comment', 5000, false), b.due ? anyDate(b.due) : ''];
}

/* ---------- routes: [method, pattern, access, handler] ---------- */
const routes = [
  ['GET', /^\/api\/config$/, 'public', () => ({ google: googleOn, mail: mail.on })],
  ['GET', /^\/api\/google$/, 'public', ({ req }) => { const p = pendingOf(req); return { email: p.email, name: p.name, existing: !!get('SELECT 1 x FROM users WHERE username = ?', p.email) }; }],
  ['POST', /^\/api\/google$/, 'public', async ({ req, res, b }) => {
    const p = pendingOf(req), u = get('SELECT * FROM users WHERE username = ?', p.email);
    let id;
    if (u) {
      // Sign-up does not verify emails, so a matching address alone does not prove that both accounts belong to the same person
      if (u.google_sub) throw bad('That email is already connected to a different Google account. Ask an admin for help.');
      const key = ipOf(req) + '|' + p.email;
      if (attempts(key) >= 10) throw new Fail(429, 'Too many wrong passwords. Try again in 15 minutes.');
      addAttempt(key);
      if (!await checkPassword(typeof b.password === 'string' ? b.password.slice(0, 200) : '', u.password)) throw new Fail(401, 'Wrong password.');
      tries.delete(key);
      run('UPDATE users SET google_sub = ?, verified = 1 WHERE id = ? AND google_sub IS NULL', p.sub, u.id); id = u.id;
    } else {
      if (!['speaker', 'coach'].includes(b.role)) throw bad('Choose speaker or coach.');
      id = Number(run("INSERT INTO users (username, name, role, password, must_change, google_sub, verified, lang) VALUES (?, ?, ?, '', 0, ?, 1, ?)", p.email, text(b.name, 'Name', 100), b.role, p.sub, langOf(b.lang)).lastInsertRowid);
    }
    lookUp();
    pending.delete(sha(cookieOf(req, 'gnew'))); setCookie(req, res, '', 0, 'gnew');
    startSession(req, res, id);
    return {};
  }],
  ['POST', /^\/api\/signup$/, 'public', async ({ req, res, b }) => {
    const name = text(b.name, 'Name', 100), e = email(b.email), pw = password(b.password), key = 'signup|' + ipOf(req);
    if (!['speaker', 'coach'].includes(b.role)) throw bad('Choose speaker or coach.'); // never admin
    if (attempts(key) >= 60) throw new Fail(429, 'Too many new accounts from this network. Try again in 15 minutes.');
    addAttempt(key); freeEmail(e, 0);
    const hash = await hashPassword(pw); freeEmail(e, 0); // checked again, because hashing takes a moment
    const id = run('INSERT INTO users (username, name, role, password, must_change, lang) VALUES (?, ?, ?, ?, 0, ?)', e, name, b.role, hash, langOf(b.lang)).lastInsertRowid;
    startSession(req, res, Number(id)); lookUp(); sendConfirm(userRow(Number(id)));
    return {};
  }],
  ['POST', /^\/api\/forgot$/, 'public', ({ req, b }) => {
    if (!mail.on) throw bad('This site cannot send email. Ask an admin to reset your password.');
    const e = email(b.email), ip = 'forgot|' + ipOf(req), key = 'forgot|' + e;
    if (attempts(ip) >= 30) throw new Fail(429, 'Too many requests. Try again in 15 minutes.');
    addAttempt(ip);
    const u = get('SELECT * FROM users WHERE username = ?', e);
    if (u && attempts(key) < 3) { addAttempt(key); post(u, 'Reset your Debate tracker password', 'Hi {0},\n\nOpen this link to choose a new password:\n\n{1}\n\nIt works once, for 1 hour. If you did not ask for this, ignore this email. Your password stays the same.\n', u.name, emailLink(u, 'reset', 1)); }
    return {}; // the same answer either way, so nobody can find out who has an account
  }],
  ['POST', /^\/api\/reset$/, 'public', async ({ req, res, b }) => {
    linkUser(b, 'reset'); const hash = await hashPassword(password(b.password)), u = linkUser(b, 'reset'); // checked again, because hashing takes a moment
    tx(() => {
      run('UPDATE users SET password = ?, must_change = 0, verified = 1 WHERE id = ?', hash, u.id); // opening the link also proves the address
      run('DELETE FROM sessions WHERE user_id = ?', u.id); run('DELETE FROM email_links WHERE user_id = ?', u.id);
      startSession(req, res, u.id);
    });
    return {};
  }],
  ['POST', /^\/api\/confirm$/, 'public', ({ b }) => {
    const u = linkUser(b, 'confirm');
    tx(() => { run('UPDATE users SET verified = 1 WHERE id = ?', u.id); run("DELETE FROM email_links WHERE user_id = ? AND kind = 'confirm'", u.id); }); return { email: u.username };
  }],
  ['POST', /^\/api\/me\/confirm$/, 'user', ({ user }) => {
    const key = 'confirm|' + user.id;
    if (!mail.on || !EMAIL.test(user.username)) throw bad('This site cannot send email to you.');
    if (user.verified) return {};
    if (attempts(key) >= 3) throw new Fail(429, 'Several links were sent already. Check your spam folder, or try again in 15 minutes.');
    addAttempt(key); sendConfirm(user); return {};
  }],
  ['PUT', /^\/api\/me\/language$/, 'user', ({ user, b }) => { run('UPDATE users SET lang = ? WHERE id = ?', langOf(b.lang), user.id); return {}; }],
  ['PUT', /^\/api\/me\/reminders$/, 'user', ({ user, b }) => { run('UPDATE users SET reminders = ? WHERE id = ?', b.on === true ? 1 : 0, user.id); return {}; }],
  ['POST', /^\/api\/login$/, 'public', async ({ req, res, b }) => {
    const name = typeof b.email === 'string' ? b.email.trim().toLowerCase().slice(0, 254) : '', ip = ipOf(req), key = ip + '|' + name;
    if (attempts(key) >= 10 || attempts(ip) >= 100) throw new Fail(429, 'Too many wrong passwords. Try again in 15 minutes.');
    addAttempt(key); addAttempt(ip); // counted before the slow check, so parallel guesses do not slip through
    const u = get('SELECT * FROM users WHERE username = ?', name);
    const ok = await checkPassword(typeof b.password === 'string' ? b.password.slice(0, 200) : '', u?.password);
    if (!u || !ok) throw new Fail(401, 'Wrong email or password.');
    tries.delete(key); const e = tries.get(ip); if (e) e.n--;
    startSession(req, res, u.id);
    return {};
  }],
  ['POST', /^\/api\/logout$/, 'public', ({ req, res }) => {
    const t = cookieOf(req); if (t) run('DELETE FROM sessions WHERE token_hash = ?', sha(t));
    setCookie(req, res, '', 0); return {};
  }],
  ['GET', /^\/api\/me$/, 'temp', ({ user }) => ({ user: publicUser(user), teams: user.must_change ? [] : myTeams(user) })],
  ['POST', /^\/api\/password$/, 'temp', async ({ req, res, user, b }) => {
    const key = 'pw|' + user.id;
    if (attempts(key) >= 10) throw new Fail(429, 'Too many wrong passwords. Try again in 15 minutes.');
    addAttempt(key);
    if (!await checkPassword(typeof b.current === 'string' ? b.current.slice(0, 200) : '', user.password)) throw bad('The current password is wrong.');
    tries.delete(key);
    if (password(b.next) === b.current) throw bad('Choose a password different from the current one.');
    const hash = await hashPassword(b.next);
    tx(() => {
      run('UPDATE users SET password = ?, must_change = 0 WHERE id = ?', hash, user.id);
      run('DELETE FROM sessions WHERE user_id = ?', user.id); run("DELETE FROM email_links WHERE user_id = ? AND kind = 'reset'", user.id); // an older reset link must not undo this
      startSession(req, res, user.id);
    });
    return {};
  }],

  ['GET', /^\/api\/teams\/(\d+)$/, 'user', ({ user, m }) => teamView(user, teamFor(user, m[1]))],

  // Coaches create and run their own teams
  ['POST', /^\/api\/teams$/, 'user', ({ user, b }) => { coachOnly(user); return saveTeam(0, coachTeam(user, b)); }],
  ['PATCH', /^\/api\/teams\/(\d+)$/, 'user', ({ user, m, b }) => { const t = managed(user, m[1]); coachOnly(user); return saveTeam(t.id, coachTeam(user, b, t)); }],
  ['DELETE', /^\/api\/teams\/(\d+)$/, 'user', ({ user, m }) => deleteTeam(managed(user, m[1]).id)],

  // Coaches (own teams) and admins
  ['POST', /^\/api\/skills$/, 'user', ({ user, b }) => {
    const teams = targetTeams(user, b.teams), name = text(b.name, 'Skill', 200);
    tx(() => teams.forEach(t => run('INSERT INTO skills (team_id, name) VALUES (?, ?)', t.id, name))); return {};
  }],
  ['PATCH', /^\/api\/skills\/(\d+)$/, 'user', ({ user, m, b }) => {
    const [s, t] = row('skills', user, m[1]); managed(user, t.id);
    run('UPDATE skills SET name = ? WHERE id = ?', text(b.name, 'Skill', 200), s.id); return {};
  }],
  ['DELETE', /^\/api\/skills\/(\d+)$/, 'user', ({ user, m }) => {
    const [s, t] = row('skills', user, m[1]); managed(user, t.id);
    run('DELETE FROM skills WHERE id = ?', s.id); return {};
  }],
  ['POST', /^\/api\/items$/, 'user', ({ user, b }) => {
    const teams = targetTeams(user, b.teams);
    if (!['debate', 'material'].includes(b.kind)) throw bad('Unknown kind of item.');
    const f = itemFields(b.kind, b);
    tx(() => teams.forEach(t => run('INSERT INTO items (team_id, kind, link, motion, comment, due) VALUES (?, ?, ?, ?, ?, ?)', t.id, b.kind, ...f))); return {};
  }],
  ['PATCH', /^\/api\/items\/(\d+)$/, 'user', ({ user, m, b }) => {
    const [i, t] = row('items', user, m[1]); managed(user, t.id);
    run('UPDATE items SET link = ?, motion = ?, comment = ?, due = ? WHERE id = ?', ...itemFields(i.kind, b), i.id); return {};
  }],
  ['DELETE', /^\/api\/items\/(\d+)$/, 'user', ({ user, m }) => {
    const [i, t] = row('items', user, m[1]); managed(user, t.id);
    run('DELETE FROM items WHERE id = ?', i.id); return {};
  }],

  // Speakers for themselves; the coach and admins for either speaker
  ['PUT', /^\/api\/items\/(\d+)\/done\/(\d+)$/, 'user', ({ user, m, b }) => {
    const [i, t] = row('items', user, m[1]), who = idOf(m[2]);
    if (!isSpeaker(t.id, who)) throw missing();
    if (who !== user.id && !manages(user, t)) throw denied();
    if (b.date === null) run('DELETE FROM completions WHERE item_id = ? AND user_id = ?', i.id, who);
    else run('INSERT INTO completions VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET date = excluded.date', i.id, who, date(b.date));
    return {};
  }],
  // Speakers for themselves; admins for anyone
  ['PUT', /^\/api\/skills\/(\d+)\/levels\/(\d+)$/, 'user', ({ user, m, b }) => {
    const [s, t] = row('skills', user, m[1]), who = idOf(m[2]);
    if (!isSpeaker(t.id, who)) throw missing();
    if (who !== user.id && user.role !== 'admin') throw denied();
    if (b.level !== null && ![1, 2, 3, 4, 5].includes(b.level)) throw bad('The level must be from 1 to 5.');
    run('INSERT INTO skill_levels VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET level = excluded.level, note = excluded.note',
      s.id, who, b.level, text(b.note, 'Note', 1000, false));
    return {};
  }],

  // Speakers choose their own Debate Directory profile; admins can do it for anyone
  ['PUT', /^\/api\/users\/(\d+)\/directory$/, 'user', ({ user, m, b }) => {
    const id = idOf(m[1]); if (id !== user.id && user.role !== 'admin') throw denied();
    run('UPDATE users SET directory = ? WHERE id = ?', directoryChoice(b), userRow(id).id); forget(id); return {};
  }],

  ['POST', /^\/api\/users\/(\d+)\/directory$/, 'user', ({ user, m }) => {
    const id = idOf(m[1]); if (id !== user.id && user.role !== 'admin') throw denied();
    run('UPDATE directory_records SET refresh = 1 WHERE user_id = ?', userRow(id).id); lookUp(); return {};
  }],

  // Speech history
  ['GET', /^\/api\/teams\/(\d+)\/speeches$/, 'user', ({ user, m }) => {
    const t = teamFor(user, m[1]);
    // Everything the team's speakers have spoken, also in earlier teams
    const list = all(`SELECT ${LISTED} FROM speeches WHERE user_id IN (SELECT user_id FROM team_speakers WHERE team_id = ?) ORDER BY id DESC`, t.id);
    const notes = new Map(all(`SELECT c.speech_id id, count(*) comments, count(*) || ':' || max(c.changed) rev FROM comments c JOIN speeches s ON s.id = c.speech_id
      WHERE s.user_id IN (SELECT user_id FROM team_speakers WHERE team_id = ?) GROUP BY c.speech_id`, t.id).map(r => [r.id, { comments: r.comments, rev: r.rev }]));
    const may = new Map(); // the same few speakers own every speech here
    for (const s of list) if (!may.has(s.user_id)) may.set(s.user_id, mayOn(user, s.user_id));
    return { ready: speechOn, speeches: list.map(s => speechView(s, may.get(s.user_id), notes.get(s.id))) };
  }],
  ['POST', /^\/api\/teams\/(\d+)\/speeches$/, 'user', ({ user, m, b }) => {
    const t = teamFor(user, m[1]), who = b.user ? idOf(b.user) : user.id; // coaches and admins upload for a speaker
    if (!isSpeaker(t.id, who) || !(who === user.id || manages(user, t))) throw denied();
    if (!speechOn) throw bad('Transcription is not set up on this server.');
    if (!LANGUAGES.includes(b.language)) throw bad('Choose a language.');
    dropStale();
    if (get("SELECT count(*) n FROM speeches WHERE user_id = ? AND status IN ('uploading','queued','running')", who).n >= WAITING) throw bad(`There are already ${WAITING} recordings waiting. Try again when one is finished.`);
    const d = speechDetails(b), may = mayOn(user, who);
    const notes = [may.self ? text(b.self, 'Self-study notes', 20000, false) : '', may.coach ? text(b.coach, 'Coach feedback', 20000, false) : ''];
    const id = Number(run(`INSERT INTO speeches (user_id, uploaded, tournament, tournament_date, round, position, result, points, motion, self_note, coach_note, language, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'uploading')`, who, Date.now(), ...Object.values(d), ...notes, b.language).lastInsertRowid);
    expected.set(id, Date.now()); return { id };
  }],
  ['PUT', /^\/api\/speeches\/(\d+)\/audio$/, 'user', async ({ req, user, m }) => {
    const s = speechOf(user, m[1], 'details');
    if (s.status !== 'uploading' || receiving.has(s.id)) throw bad('This speech already has a recording.');
    receiving.add(s.id); expected.delete(s.id);
    try {
      if (Number(req.headers['content-length']) > MAX_UPLOAD) throw new Fail(413, 'This file is larger than 200 MB. Use an audio file instead of a video.');
      let n = 0;
      await pipeline(req, async function* (parts) { for await (const p of parts) { n += p.length; if (n > MAX_UPLOAD) throw new Fail(413, 'This file is larger than 200 MB. Use an audio file instead of a video.'); yield p; } }, fs.createWriteStream(audioOf(s.id)));
      if (!n) throw bad('This file is empty.');
      if (!run("UPDATE speeches SET status = 'queued' WHERE id = ?", s.id).changes) throw missing(); // deleted meanwhile
    } catch (e) { dropAudio(s.id); run('DELETE FROM speeches WHERE id = ?', s.id); throw e; }
    finally { receiving.delete(s.id); }
    nextSpeech(); return {};
  }, 'file'],
  ['GET', /^\/api\/speeches\/(\d+)$/, 'user', ({ user, m }) => { const s = speechOf(user, m[1]); return { ...speechView(s, mayOn(user, s.user_id), notesOf(s.id)), transcript: s.transcript, self: s.self_note, coach: s.coach_note, notes: all('SELECT c.id, c.user_id user, u.name, c.paragraph, c.quote, c.text, c.created FROM comments c JOIN users u ON u.id = c.user_id WHERE c.speech_id = ? ORDER BY c.id', s.id) }; }],
  ['PATCH', /^\/api\/speeches\/(\d+)$/, 'user', ({ user, m, b }) => {
    // Each part is changed only if it was sent, and only by those who may
    const s = speechOf(user, m[1]), may = mayOn(user, s.user_id), need = k => { if (!may[k]) throw denied(); };
    const d = b.details && (need('details'), speechDetails(b.details));
    if (b.self !== undefined) need('self');
    if (b.coach !== undefined) need('coach');
    if (b.transcript !== undefined) { need('owner'); if (s.status !== 'done') throw bad('This speech has no transcript yet.'); }
    tx(() => {
      if (d) run('UPDATE speeches SET tournament = ?, tournament_date = ?, round = ?, position = ?, result = ?, points = ?, motion = ? WHERE id = ?', ...Object.values(d), s.id);
      if (b.self !== undefined) run('UPDATE speeches SET self_note = ? WHERE id = ?', text(b.self, 'Self-study notes', 20000, false), s.id);
      if (b.coach !== undefined) run('UPDATE speeches SET coach_note = ? WHERE id = ?', text(b.coach, 'Coach feedback', 20000, false), s.id);
      if (b.transcript !== undefined) { const v = text(b.transcript, 'Transcript', 200000); run('UPDATE speeches SET transcript = ?, words = ? WHERE id = ?', v, words(v), s.id); }
    });
    return {};
  }, 'long'],
  ['DELETE', /^\/api\/speeches\/(\d+)$/, 'user', ({ user, m }) => {
    const s = speechOf(user, m[1], 'owner'); // the speaker or an admin, as before
    run('DELETE FROM speeches WHERE id = ?', s.id); stopSpeeches([s.id]); return {};
  }],

  // Comments on paragraphs: everyone who reads the speech writes, and people change their own
  ['POST', /^\/api\/speeches\/(\d+)\/comments$/, 'user', ({ user, m, b }) => {
    const s = speechOf(user, m[1]), n = b.paragraph ?? null;
    if (s.status !== 'done') throw bad('This speech has no transcript yet.');
    const quote = n === null ? '' : Number.isSafeInteger(n) && s.transcript.split(/\n{2,}/)[n]; // the page splits it the same way
    if (quote === undefined || quote === false) throw bad('That paragraph is not there any more. Reload the page.');
    if (get('SELECT count(*) n FROM comments WHERE speech_id = ?', s.id).n >= 500) throw bad('This speech has too many comments.');
    run('INSERT INTO comments (speech_id, user_id, paragraph, quote, text, created, changed) VALUES (?, ?, ?, ?, ?, ?, ?)', s.id, user.id, n, quote.slice(0, 300), text(b.text, 'Comment', 5000), Date.now(), Date.now());
    return {};
  }],
  ['PATCH', /^\/api\/comments\/(\d+)$/, 'user', ({ user, m, b }) => { run('UPDATE comments SET text = ?, changed = ? WHERE id = ?', text(b.text, 'Comment', 5000), Date.now(), ownComment(user, m[1]).id); return {}; }],
  ['DELETE', /^\/api\/comments\/(\d+)$/, 'user', ({ user, m }) => { run('DELETE FROM comments WHERE id = ?', ownComment(user, m[1]).id); return {}; }],

  // Control panel
  ['GET', /^\/api\/admin$/, 'admin', () => ({
    users: all('SELECT * FROM users ORDER BY name').map(u => ({ ...publicUser(u), teams: teamsOf(u.id) })),
    teams: all('SELECT * FROM teams ORDER BY name').map(t => people(t, true)),
  })],
  ['POST', /^\/api\/admin\/users$/, 'admin', async ({ b }) => {
    const v = [email(b.email), text(b.name, 'Name', 100), role(b.role)], pw = tempPassword(), hash = await hashPassword(pw);
    freeEmail(v[0], 0);
    run('INSERT INTO users (username, name, role, password) VALUES (?, ?, ?, ?)', ...v, hash); lookUp();
    return { password: pw };
  }],
  ['PATCH', /^\/api\/admin\/users\/(\d+)$/, 'admin', ({ m, b }) => {
    const u = userRow(m[1]), r = role(b.role), n = freeEmail(b.email === u.username ? u.username : email(b.email), u.id), name = text(b.name, 'Name', 100);
    if (r !== u.role) {
      if (lastAdmin(u)) throw bad('This is the only admin. Make someone else an admin first.');
      const coaches = get('SELECT 1 x FROM teams WHERE coach_id = ?', u.id), speaks = get('SELECT 1 x FROM team_speakers WHERE user_id = ?', u.id);
      if ((coaches && r === 'speaker') || (speaks && r !== 'speaker')) throw bad(`Replace this person in their teams first: ${teamsOf(u.id).join(', ')}.`);
    }
    tx(() => {
      run('UPDATE users SET username = ?, name = ?, role = ? WHERE id = ?', n, name, r, u.id);
      if (n !== u.username) { run('UPDATE users SET verified = 0 WHERE id = ?', u.id); run('DELETE FROM email_links WHERE user_id = ?', u.id); }
    });
    if (name !== u.name || r !== u.role) forget(u.id);
    return {};
  }],
  ['DELETE', /^\/api\/admin\/users\/(\d+)$/, 'admin', ({ user, m }) => {
    const u = userRow(m[1]), t = teamsOf(u.id);
    if (u.id === user.id) throw bad('You cannot delete your own account.');
    if (t.length) throw bad(`Replace this person in their teams first: ${t.join(', ')}.`);
    const s = unfinished(u.id); run('DELETE FROM users WHERE id = ?', u.id); stopSpeeches(s.map(x => x.id)); return {};
  }],
  ['POST', /^\/api\/admin\/users\/(\d+)\/reset$/, 'admin', async ({ m }) => {
    const u = userRow(m[1]), pw = tempPassword(), hash = await hashPassword(pw);
    tx(() => {
      run('UPDATE users SET password = ?, must_change = 1, google_sub = NULL WHERE id = ?', hash, u.id); // Google is disconnected too, in case someone else controls that account
      run('DELETE FROM sessions WHERE user_id = ?', u.id); run("DELETE FROM email_links WHERE user_id = ? AND kind = 'reset'", u.id);
    });
    return { password: pw };
  }],
  ['POST', /^\/api\/admin\/mail$/, 'admin', async ({ user }) => {
    if (!mail.on) throw bad('Email is not set up. The README explains how.');
    try { await mail.send(user.username, Lang.text(user.lang || 'en', 'Test from Debate tracker'), Lang.text(user.lang || 'en', 'Email works. Password resets, confirmations and reminders can be sent.\n')); }
    catch (e) { throw bad(`It did not work. ${e.message}`); }
    return {};
  }],
  // A fresh copy of the whole database, to keep away from this server
  ['GET', /^\/api\/admin\/backup$/, 'admin', async ({ res, user }) => {
    const file = backup.fresh(), d = new Date(), p = n => String(n).padStart(2, '0');
    try {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': fs.statSync(file).size, 'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="tracker-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.db"` });
      await pipeline(fs.createReadStream(file), res);
      log(`${user.username} downloaded a backup.`);
    } finally { fs.rmSync(file, { force: true }); }
  }],
  ['POST', /^\/api\/admin\/teams$/, 'admin', ({ b }) => saveTeam(0, adminTeam(b))],
  ['PATCH', /^\/api\/admin\/teams\/(\d+)$/, 'admin', ({ user, m, b }) => saveTeam(teamFor(user, m[1]).id, adminTeam(b))],
  ['DELETE', /^\/api\/admin\/teams\/(\d+)$/, 'admin', ({ user, m }) => deleteTeam(teamFor(user, m[1]).id)],
];

/* ---------- http ---------- */
const PUB = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const files = new Map(); // only these exact paths are served
const small = { // text files are compressed once, when the app starts
  br: b => zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_SIZE_HINT]: b.length } }),
  gzip: b => zlib.gzipSync(b, { level: 9 }),
};
for (const f of fs.readdirSync(PUB, { recursive: true })) {
  const type = TYPES[path.extname(f)];
  if (!type) continue;
  const body = fs.readFileSync(path.join(PUB, f)), text = /^text|svg/.test(type);
  files.set('/' + f.split(path.sep).join('/'), { type, body, tag: `W/"${sha(body).slice(0, 24)}"`, br: text && small.br(body), gzip: text && small.gzip(body) });
}
// Pages name their scripts and styles with a code from each file's contents, such as /app.js?v=3f9a1c2b.
// After an update the addresses change, so no browser or cache in between can keep running an old copy.
const entry = body => { const text = Buffer.from(body); return { type: TYPES['.html'], body: text, tag: `W/"${sha(text).slice(0, 24)}"`, br: small.br(text), gzip: small.gzip(text) }; };
const stamp = html => html.replace(/(src|href)="(\/[\w./-]+\.(?:js|css|svg))"/g, (m, attr, file) => files.has(file) ? `${attr}="${file}?v=${sha(files.get(file).body).slice(0, 8)}"` : m);
files.set('/index.html', entry(stamp(files.get('/index.html').body.toString())));
files.set('/', files.get('/index.html'));

// The privacy policy and terms are filled in from the settings, so they describe only what this site uses
const OWNER = (process.env.SITE_OWNER || '').trim(), CONTACT = (process.env.CONTACT_EMAIL || '').trim();
if (!OWNER || !EMAIL.test(CONTACT)) console.error('The privacy policy and terms need SITE_OWNER (who runs the site) and CONTACT_EMAIL (where people can reach you).');
const uses = { google: googleOn, mail: mail.on, directory: directoryOn, speech: process.env.TRANSCRIBE !== 'off' };
const esc = v => v.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), site = GOOGLE.base || mail.base;
for (const page of ['privacy', 'terms']) {
  let html = files.get(`/${page}.html`).body.toString();
  // The Cyrillic text is made from the Latin one, outside tags. [[Text]] and {{fields}} stay in Latin script.
  const latin = /<article [^>]*lang="sr-Latn">[^]*?<\/article>/.exec(html)?.[0];
  if (latin) html = html.replace(latin, () => latin + '\n' + latin.replace('lang="sr-Latn"', 'lang="sr-Cyrl"').replace(/(<[^>]*>)|([^<]+)/g, (_, tag, t) => tag || Lang.cyrillic(t.replace(/\{\{\w+\}\}/g, '[[$&]]'))));
  html = html.replace(/\[\[|\]\]/g, '')
    .replace(/<!--if (\w+)-->([^]*?)<!--end-->/g, (_, k, part) => uses[k] ? part : '')
    .replaceAll('{{owner}}', esc(OWNER || 'the person who runs this site'))
    .replaceAll('{{contact}}', EMAIL.test(CONTACT) ? `<a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a>` : "this site's admin")
    .replaceAll('{{site}}', site ? `<a href="${esc(site)}/">${esc(site.replace(/^https?:\/\//, ''))}</a>` : 'this site');
  files.delete(`/${page}.html`);
  files.set('/' + page, entry(stamp(html)));
}

function body(req, max) {
  return new Promise((ok, no) => {
    const parts = []; let n = 0;
    req.on('data', c => { n += c.length; if (n <= max) parts.push(c); });
    req.on('end', () => {
      if (n > max) return no(new Fail(413, 'That is too much text.'));
      try { const v = JSON.parse(Buffer.concat(parts).toString() || '{}'); if (!v || typeof v !== 'object') throw 0; ok(v); }
      catch { no(bad('The request was not valid.')); }
    });
    req.on('error', no);
  });
}
function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
async function handle(req, res) {
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  const url = req.url.split('?')[0];
  if (googleOn && req.method === 'GET' && url === '/auth/google') return googleStart(req, res);
  if (googleOn && req.method === 'GET' && url === '/auth/google/callback') return googleCallback(req, res);
  if (!url.startsWith('/api/')) {
    const f = files.get(url);
    if (!f || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const headers = { 'Cache-Control': url.startsWith('/fonts/') ? 'public, max-age=2592000' : 'no-cache', ETag: f.tag, Vary: 'Accept-Encoding' };
    if ((req.headers['if-none-match'] || '').includes(f.tag.slice(3, -1))) { res.writeHead(304, headers); return res.end(); } // the browser already has this version
    const how = ['br', 'gzip'].find(k => f[k] && new RegExp(`\\b${k}\\b(?!\\s*;\\s*q=0(\\.0*)?\\s*(,|$))`).test(req.headers['accept-encoding'] || '')), sends = how ? f[how] : f.body;
    res.writeHead(200, { ...headers, 'Content-Type': f.type, 'Content-Length': sends.length, ...(how ? { 'Content-Encoding': how } : {}) });
    return res.end(req.method === 'HEAD' ? undefined : sends);
  }
  let m; const route = routes.find(r => r[0] === req.method && (m = r[1].exec(url)));
  if (!route) throw new Fail(404, 'Not found.');
  let b = {};
  if (req.method !== 'GET') {
    // Other sites cannot send these requests with a person's session
    const site = req.headers['sec-fetch-site'];
    if ((site && site !== 'same-origin') || !(route[4] === 'file' ? /^application\/octet-stream$/ : /^application\/json\b/).test(req.headers['content-type'] || '')) throw denied();
    if (route[4] !== 'file') b = await body(req, route[4] === 'long' ? 1500000 : 300000); // a long transcript needs more room
  }
  const user = currentUser(req), access = route[2];
  if (access !== 'public') {
    if (!user) throw new Fail(401, 'Sign in to continue.');
    if (access !== 'temp' && user.must_change) throw new Fail(403, 'Choose a new password first.');
    if (access === 'admin' && user.role !== 'admin') throw denied();
  }
  const out = await route[3]({ req, res, user, m, b });
  if (!res.headersSent) json(res, 200, out); // a download has sent its answer already
}
const server = http.createServer((req, res) => handle(req, res).catch(e => {
  if (!(e instanceof Fail)) log(req.method, req.url.split('?')[0], e);
  if (res.headersSent || res.destroyed) return res.destroy();
  if (!req.complete) res.setHeader('Connection', 'close'); // stop receiving a refused upload
  json(res, e instanceof Fail ? e.status : 500, { error: e instanceof Fail ? e.message : 'Something went wrong on the server.' });
}));
// For hosts without a terminal: creates the first admin from two settings. It does nothing once there is an admin.
async function firstAdmin() {
  const address = (process.env.ADMIN_EMAIL || '').trim().toLowerCase(), pw = process.env.ADMIN_PASSWORD || '';
  const none = () => !get("SELECT 1 x FROM users WHERE role = 'admin'");
  if (!address || !none()) return;
  if (!EMAIL.test(address) || pw.length < 10 || pw.length > 200) return console.error('No admin was created. ADMIN_EMAIL must be an email address and ADMIN_PASSWORD needs 10 to 200 characters.');
  const hash = await hashPassword(pw);
  if (!none()) return;
  if (get('SELECT 1 x FROM users WHERE username = ?', address)) return console.error('No admin was created, because ADMIN_EMAIL already has an account.');
  run("INSERT INTO users (username, name, role, password, must_change) VALUES (?, 'Admin', 'admin', ?, 1)", address, hash);
  console.log(`Created admin ${address}. You will choose a new password when you first sign in.`);
}
server.requestTimeout = 3600e3; // recordings can take a while on a slow connection
server.listen(PORT, HOST, () => {
  console.log(`Debate tracker is running on http://${HOST}:${PORT}`);
  startSpeech();
  lookUp(); // only for speakers whose first lookup was interrupted
  reminders.start();
  backup.start();
  firstAdmin().catch(e => log(e));
  if (!process.env.ADMIN_EMAIL && !get("SELECT 1 x FROM users WHERE role = 'admin'")) console.log('No admin yet. Run: node create-admin.js <email> "Full name"');
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { stopping = true; speechJob?.child.kill('SIGKILL'); server.close(() => process.exit(0)); server.closeAllConnections(); });
