'use strict';
// Skills: the coach's list for a team, and each speaker's own level and note for every skill
const { get, run, tx } = require('../db');
const { bad, denied } = require('../errors');
const { FIELD } = require('../checks');
const { LEVEL } = require('../../public/rules.js');
const { row, managedRow, targetTeams, pupilFor } = require('./access');

const routes = [
  {
    method: 'POST',
    path: '/api/skills',
    access: 'user',
    handle: ({ user, data }) => {
      const teams = targetTeams(user, data.teams),
        name = FIELD.skill(data.name);
      if (teams.some(t => t.kind === 'group')) throw bad('Groups have no skills.');
      tx(() => teams.forEach(t => run('INSERT INTO skills (team_id, name) VALUES (?, ?)', t.id, name)));
      return {};
    },
  },
  {
    method: 'PATCH',
    path: '/api/skills/:skill',
    access: 'user',
    handle: ({ user, params, data }) => {
      const [s] = managedRow('skills', user, params.skill);
      run('UPDATE skills SET name = ? WHERE id = ?', FIELD.skill(data.name), s.id);
      return {};
    },
  },
  {
    method: 'DELETE',
    path: '/api/skills/:skill',
    access: 'user',
    handle: ({ user, params }) => {
      const [s] = managedRow('skills', user, params.skill);
      run('DELETE FROM skills WHERE id = ?', s.id);
      return {};
    },
  },
  // Speakers for themselves; admins for anyone
  {
    method: 'PUT',
    path: '/api/skills/:skill/levels/:user',
    access: 'user',
    handle: ({ user, params, data }) => {
      const [s, t] = row('skills', user, params.skill),
        who = pupilFor(user, t, params.user);
      if (who !== user.id && user.role !== 'admin') throw denied(); // not the coach: a level is the speaker's own opinion
      if (data.level !== null && !(Number.isInteger(data.level) && data.level >= LEVEL.min && data.level <= LEVEL.max))
        throw bad('The level must be from 1 to 10.');
      const note = FIELD.note.optional(data.note),
        before = get('SELECT level FROM skill_levels WHERE skill_id = ? AND user_id = ?', s.id, who)?.level ?? null;
      tx(() => {
        run(
          'INSERT INTO skill_levels VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET level = excluded.level, note = excluded.note',
          s.id,
          who,
          data.level,
          note,
        );
        // The calendar shows when a level changed. A change to the note alone is not a level change.
        if (before !== data.level)
          run(
            'INSERT INTO level_changes (skill_id, user_id, before, after, at) VALUES (?, ?, ?, ?, ?)',
            s.id,
            who,
            before,
            data.level,
            Date.now(),
          );
      });
      return {};
    },
  },
];

module.exports = { routes };
