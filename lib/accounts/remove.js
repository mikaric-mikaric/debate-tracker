'use strict';
// Deleting an account, with everything that is that person's
const { get, all, run, tx } = require('../db');
const { unfinished, stopSpeeches } = require('../speeches/queue');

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
  stopSpeeches(working);
}

module.exports = { deleteAccount };
