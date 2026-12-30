'use strict';
// The order of the sections on the Training tab, which the admin chooses in the control panel. A new team starts with the
// order saved last. The admin can also give that order to every team there is.
const { get, run, tx } = require('../db');
const { bad } = require('../errors');
const { SECTIONS } = require('../../public/rules.js');

// A stored order as a list. A section added in a later version, and missing from a saved order, goes last.
function sectionOrder(stored) {
  let saved = [];
  try {
    saved = JSON.parse(stored || '[]');
  } catch {}
  const known = saved.filter(s => SECTIONS.includes(s));
  return [...known, ...SECTIONS.filter(s => !known.includes(s))];
}
const forNewTeams = () => get("SELECT value FROM settings WHERE key = 'sections'")?.value || '';

function setSections({ sections: list, everyone }) {
  const valid = Array.isArray(list) && list.length === SECTIONS.length && SECTIONS.every(s => list.includes(s));
  if (!valid || typeof everyone !== 'boolean') throw bad('The request was not valid.');
  const value = JSON.stringify(list);
  tx(() => {
    run(
      "INSERT INTO settings (key, value) VALUES ('sections', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      value,
    );
    if (everyone) run('UPDATE teams SET sections = ?', value);
  });
}

const routes = [
  {
    method: 'PUT',
    path: '/api/admin/sections',
    access: 'admin',
    handle: ({ data }) => {
      setSections(data);
      return { sections: sectionOrder(forNewTeams()) };
    },
  },
];

module.exports = { sectionOrder, forNewTeams, routes };
