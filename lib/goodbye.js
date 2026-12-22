'use strict';
// Deleting your own account, with everything that is yours
const { get, all, run, tx, checkPassword } = require('../db');
const { Fail, bad } = require('./common');
const { setCookie, tries, attempts, addAttempt } = require('./sessions');
const { unfinished, stopSpeeches } = require('./speeches');

// What goes: the person's speeches, notes, comments, ticks, levels, plans and records (through ON DELETE CASCADE), and every
// team and group they coach, with its debates, materials, files and motions. Their pupils keep their own speeches and records.
// As a pupil, they leave their teams; a team left with nobody in it goes too. Their reference files go once no team uses them.
function deleteAccount(id) {
  const working = unfinished(id);
  tx(() => {
    const files = all('SELECT id FROM ref_files WHERE user_id = ?', id).map(f => f.id),
      left = all('SELECT team_id FROM team_speakers WHERE user_id = ?', id).map(t => t.team_id);
    run('DELETE FROM teams WHERE coach_id = ?', id);
    run('DELETE FROM team_speakers WHERE user_id = ?', id);
    for (const t of left)
      if (!get('SELECT 1 x FROM team_speakers WHERE team_id = ?', t)) run('DELETE FROM teams WHERE id = ?', t);
    run('DELETE FROM users WHERE id = ?', id);
    // After the account, because a speaker's files leave their teams' References tabs together with it
    for (const f of files) run('DELETE FROM ref_files WHERE id = ? AND id NOT IN (SELECT file_id FROM refs)', f);
  });
  stopSpeeches(working.map(s => s.id));
}

const routes = [
  {
    method: 'DELETE',
    path: /^\/api\/me$/,
    access: 'user',
    handle: async ({ req, res, user, data }) => {
      const key = 'delete|' + user.id;
      if (attempts(key) >= 10) throw new Fail(429, 'Too many wrong passwords. Try again in 15 minutes.');
      addAttempt(key);
      // The password, so that someone at an unlocked computer cannot do it. An account with only Google types its email instead.
      if (user.password) {
        if (!(await checkPassword(typeof data.password === 'string' ? data.password.slice(0, 200) : '', user.password)))
          throw bad('The password is wrong.');
      } else if (
        String(data.email ?? '')
          .trim()
          .toLowerCase() !== user.username.toLowerCase()
      )
        throw bad('Type the email address of your account.');
      tries.delete(key);
      // The site always keeps one admin
      if (user.role === 'admin' && get("SELECT count(*) n FROM users WHERE role = 'admin'").n < 2)
        throw bad('You are the only admin. Make someone else an admin first.');
      deleteAccount(user.id);
      setCookie(req, res, '', 0);
      res.setHeader('Clear-Site-Data', '"cache"');
      return {};
    },
  },
];

module.exports = { deleteAccount, routes };
