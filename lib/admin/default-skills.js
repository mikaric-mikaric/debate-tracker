'use strict';
// Default skills: new teams get a copy of this list. Changing it does not change teams that already exist.
const { get, all, run, tx } = require('../db');
const { bad, missing } = require('../errors');
const { idOf, FIELD } = require('../checks');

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

const routes = [
  {
    method: 'POST',
    path: '/api/admin/skills',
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
    path: '/api/admin/skills/:skill',
    access: 'admin',
    handle: ({ params, data }) => {
      const d = defaultSkill(params.skill);
      run('UPDATE default_skills SET name = ? WHERE id = ?', skillName(data, d.id), d.id);
      return {};
    },
  },
  {
    method: 'DELETE',
    path: '/api/admin/skills/:skill',
    access: 'admin',
    handle: ({ params }) => {
      run('DELETE FROM default_skills WHERE id = ?', defaultSkill(params.skill).id);
      return {};
    },
  },
  // Swaps a skill with the one above or below it
  {
    method: 'POST',
    path: '/api/admin/skills/:skill/move',
    access: 'admin',
    handle: ({ params, data }) => {
      if (![-1, 1].includes(data.by)) throw bad('The request was not valid.');
      const list = defaults(),
        i = list.findIndex(d => d.id === defaultSkill(params.skill).id),
        j = i + data.by;
      if (j < 0 || j >= list.length) return {}; // already first or last
      [list[i], list[j]] = [list[j], list[i]];
      tx(() => list.forEach((d, place) => run('UPDATE default_skills SET place = ? WHERE id = ?', place, d.id)));
      return {};
    },
  },
];

module.exports = { defaults, routes };
