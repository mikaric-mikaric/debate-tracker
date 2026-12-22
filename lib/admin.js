'use strict';
// The control panel, for admins
const fs = require('node:fs');
const { pipeline } = require('node:stream/promises');
const { log, get, all, run, tx, hashPassword, tempPassword } = require('../db');
const mail = require('../mail');
const backup = require('../backup');
const Lang = require('../public/lang.js');
const { bad, missing, email, role, idOf, FIELD } = require('./common');
const { teamFor, userRow } = require('./access');
const records = require('./records');
const { deleteTeam, people, saveTeam, adminTeam } = require('./teams');
const { publicUser, freeEmail } = require('./accounts');
const { unfinished, stopSpeeches } = require('./speeches');
const { tabOrder, setTabOrder } = require('./settings');

const teamsOf = id =>
  all(
    'SELECT name FROM teams WHERE coach_id = ? OR id IN (SELECT team_id FROM team_speakers WHERE user_id = ?) ORDER BY name',
    id,
    id,
  ).map(t => t.name);
const MAX_DEFAULTS = 100;
const defaults = () => all('SELECT id, name FROM default_skills ORDER BY place, id');
function defaultSkill(id) {
  const d = get('SELECT * FROM default_skills WHERE id = ?', idOf(id));
  if (!d) throw missing();
  return d;
}
// The same limit as team skills. The same name twice is refused, because it would give every new team a duplicate.
function skillName(b, id = 0) {
  const name = FIELD.skill(b.name);
  if (get('SELECT 1 x FROM default_skills WHERE name = ? COLLATE NOCASE AND id <> ?', name, id))
    throw bad('There is already a default skill with that name.');
  return name;
}
const lastAdmin = u => u.role === 'admin' && get("SELECT count(*) n FROM users WHERE role = 'admin'").n === 1;

const routes = [
  // Control panel
  {
    method: 'GET',
    path: /^\/api\/admin$/,
    access: 'admin',
    handle: () => ({
      users: all('SELECT * FROM users ORDER BY name').map(u => ({ ...publicUser(u), teams: teamsOf(u.id) })),
      teams: all('SELECT * FROM teams ORDER BY name').map(t => people(t, true)),
      skills: defaults(),
      tabs: tabOrder(),
    }),
  },

  // Default skills: new teams get a copy. Changing them does not change teams that already exist.
  {
    method: 'POST',
    path: /^\/api\/admin\/skills$/,
    access: 'admin',
    handle: ({ data }) => {
      const name = skillName(data);
      if (get('SELECT count(*) n FROM default_skills').n >= MAX_DEFAULTS)
        throw bad('There are too many default skills.');
      run(
        'INSERT INTO default_skills (name, place) VALUES (?, ?)',
        name,
        (get('SELECT max(place) p FROM default_skills').p ?? 0) + 1,
      );
      return {};
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/admin\/skills\/(\d+)$/,
    access: 'admin',
    handle: ({ params, data }) => {
      const d = defaultSkill(params[1]);
      run('UPDATE default_skills SET name = ? WHERE id = ?', skillName(data, d.id), d.id);
      return {};
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/admin\/skills\/(\d+)$/,
    access: 'admin',
    handle: ({ params }) => {
      run('DELETE FROM default_skills WHERE id = ?', defaultSkill(params[1]).id);
      return {};
    },
  },
  // The order of the tabs on every team page, for everyone
  {
    method: 'PUT',
    path: /^\/api\/admin\/tabs$/,
    access: 'admin',
    handle: ({ data }) => {
      setTabOrder(data.tabs);
      return { tabs: tabOrder() };
    },
  },
  // Swaps a skill with the one above or below it
  {
    method: 'POST',
    path: /^\/api\/admin\/skills\/(\d+)\/move$/,
    access: 'admin',
    handle: ({ params, data }) => {
      if (![-1, 1].includes(data.by)) throw bad('The request was not valid.');
      const list = defaults(),
        i = list.findIndex(d => d.id === defaultSkill(params[1]).id),
        j = i + data.by;
      if (j < 0 || j >= list.length) return {}; // already first or last
      tx(() => {
        run('UPDATE default_skills SET place = ? WHERE id = ?', j, list[i].id);
        run('UPDATE default_skills SET place = ? WHERE id = ?', i, list[j].id);
        list.forEach((d, n) => {
          if (n !== i && n !== j) run('UPDATE default_skills SET place = ? WHERE id = ?', n, d.id);
        });
      });
      return {};
    },
  },
  {
    method: 'POST',
    path: /^\/api\/admin\/users$/,
    access: 'admin',
    handle: async ({ data }) => {
      const v = [email(data.email), FIELD.name(data.name), role(data.role)],
        pw = tempPassword(),
        hash = await hashPassword(pw);
      freeEmail(v[0], 0);
      run('INSERT INTO users (username, name, role, password) VALUES (?, ?, ?, ?)', ...v, hash);
      records.lookUp();
      return { password: pw };
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/admin\/users\/(\d+)$/,
    access: 'admin',
    handle: ({ params, data }) => {
      const u = userRow(params[1]),
        r = role(data.role),
        n = freeEmail(data.email === u.username ? u.username : email(data.email), u.id),
        name = FIELD.name(data.name);
      if (r !== u.role) {
        if (lastAdmin(u)) throw bad('This is the only admin. Make someone else an admin first.');
        const coaches = get('SELECT 1 x FROM teams WHERE coach_id = ?', u.id),
          speaks = get('SELECT 1 x FROM team_speakers WHERE user_id = ?', u.id);
        if ((coaches && r === 'speaker') || (speaks && r !== 'speaker'))
          throw bad(`Replace this person in their teams first: ${teamsOf(u.id).join(', ')}.`);
      }
      tx(() => {
        run('UPDATE users SET username = ?, name = ?, role = ? WHERE id = ?', n, name, r, u.id);
        if (n !== u.username) {
          run('UPDATE users SET verified = 0 WHERE id = ?', u.id);
          run('DELETE FROM email_links WHERE user_id = ?', u.id);
        }
      });
      if (name !== u.name || r !== u.role) records.forget(u.id);
      return {};
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/admin\/users\/(\d+)$/,
    access: 'admin',
    handle: ({ user, params }) => {
      const u = userRow(params[1]),
        t = teamsOf(u.id);
      if (u.id === user.id) throw bad('You cannot delete your own account.');
      if (t.length) throw bad(`Replace this person in their teams first: ${t.join(', ')}.`);
      const s = unfinished(u.id);
      run('DELETE FROM users WHERE id = ?', u.id);
      stopSpeeches(s.map(x => x.id));
      return {};
    },
  },
  {
    method: 'POST',
    path: /^\/api\/admin\/users\/(\d+)\/reset$/,
    access: 'admin',
    handle: async ({ params }) => {
      const u = userRow(params[1]),
        pw = tempPassword(),
        hash = await hashPassword(pw);
      tx(() => {
        run('UPDATE users SET password = ?, must_change = 1, google_sub = NULL, feed = NULL WHERE id = ?', hash, u.id); // Google and the calendar link are turned off too, in case someone else controls that account
        run('DELETE FROM sessions WHERE user_id = ?', u.id);
        run("DELETE FROM email_links WHERE user_id = ? AND kind = 'reset'", u.id);
      });
      return { password: pw };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/admin\/mail$/,
    access: 'admin',
    handle: async ({ user }) => {
      if (!mail.on) throw bad('Email is not set up. The README explains how.');
      try {
        await mail.send(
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
    path: /^\/api\/admin\/backup$/,
    access: 'admin',
    handle: async ({ res, user }) => {
      const file = backup.fresh(),
        d = new Date(),
        p = n => String(n).padStart(2, '0');
      try {
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': fs.statSync(file).size,
          'Cache-Control': 'no-store',
          'Content-Disposition': `attachment; filename="tracker-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.db"`,
        });
        await pipeline(fs.createReadStream(file), res);
        log(`${user.username} downloaded a backup.`);
      } finally {
        fs.rmSync(file, { force: true });
      }
    },
  },
  {
    method: 'POST',
    path: /^\/api\/admin\/teams$/,
    access: 'admin',
    handle: ({ data }) => saveTeam(0, adminTeam(data)),
  },
  {
    method: 'PATCH',
    path: /^\/api\/admin\/teams\/(\d+)$/,
    access: 'admin',
    handle: ({ user, params, data }) => saveTeam(teamFor(user, params[1]).id, adminTeam(data)),
  },
  {
    method: 'DELETE',
    path: /^\/api\/admin\/teams\/(\d+)$/,
    access: 'admin',
    handle: ({ user, params }) => deleteTeam(teamFor(user, params[1]).id),
  },
];

module.exports = { routes };
