'use strict';
// The control panel, for admins
const fs = require('node:fs');
const { pipeline } = require('node:stream/promises');
const { log, get, all, run, tx, hashPassword, tempPassword } = require('../db');
const mail = require('../mail');
const backup = require('../backup');
const Lang = require('../public/lang.js');
const { bad, text, email, role } = require('./common');
const { teamFor, userRow } = require('./access');
const records = require('./records');
const { deleteTeam, people, saveTeam, adminTeam } = require('./teams');
const { publicUser, freeEmail } = require('./accounts');
const { unfinished, stopSpeeches } = require('./speeches');

const teamsOf = id => all('SELECT name FROM teams WHERE coach_id = ? OR id IN (SELECT team_id FROM team_speakers WHERE user_id = ?) ORDER BY name', id, id).map(t => t.name);
const lastAdmin = u => u.role === 'admin' && get("SELECT count(*) n FROM users WHERE role = 'admin'").n === 1;

const routes = [
  // Control panel
  ['GET', /^\/api\/admin$/, 'admin', () => ({
    users: all('SELECT * FROM users ORDER BY name').map(u => ({ ...publicUser(u), teams: teamsOf(u.id) })),
    teams: all('SELECT * FROM teams ORDER BY name').map(t => people(t, true)),
  })],
  ['POST', /^\/api\/admin\/users$/, 'admin', async ({ b }) => {
    const v = [email(b.email), text(b.name, 'Name', 100), role(b.role)], pw = tempPassword(), hash = await hashPassword(pw);
    freeEmail(v[0], 0);
    run('INSERT INTO users (username, name, role, password) VALUES (?, ?, ?, ?)', ...v, hash); records.lookUp();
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
    if (name !== u.name || r !== u.role) records.forget(u.id);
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

module.exports = { routes };
