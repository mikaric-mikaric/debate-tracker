'use strict';
// The team page: its people, skills with levels, debates and materials with ticks, and competition records
const { sectionOrder } = require('../admin/sections');
const { all } = require('../db');
const { directory } = require('../config');
const { recordOf } = require('../directory/records');
const { teamFor, manages, mayChangeFile } = require('./access');
const { homeworkOf } = require('./homework');
const { people } = require('./members');

// Rows as { [row[key]]: { [the person's id]: value(row) } }
function byPerson(rows, key, value) {
  const out = {};
  for (const r of rows) (out[r[key]] ??= {})[r.user_id] = value(r);
  return out;
}
function teamView(user, t) {
  const who = people(user, t),
    shown = new Set(who.speakers.map(s => s.id)), // a group's student gets only their own levels and ticks
    mayShow = r => shown.has(r.user_id);
  const levels = byPerson(
    all('SELECT l.* FROM skill_levels l JOIN skills s ON s.id = l.skill_id WHERE s.team_id = ?', t.id).filter(mayShow),
    'skill_id',
    r => ({ level: r.level, note: r.note }),
  );
  const done = byPerson(
    all('SELECT c.* FROM completions c JOIN items i ON i.id = c.item_id WHERE i.team_id = ?', t.id).filter(mayShow),
    'item_id',
    r => r.date,
  );
  // file: the kind of file ('pdf', 'md' or 'txt') of a material that is a reference file. canEdit: whether this user may
  // change its text. The file can be in another team of the coach, so that team's coach counts and not this one's.
  const items = all(
    `SELECT i.*, f.type file, r.by file_by, o.coach_id file_coach FROM items i LEFT JOIN refs r ON r.id = i.ref_id
    LEFT JOIN ref_files f ON f.id = r.file_id LEFT JOIN teams o ON o.id = r.team_id
    WHERE i.team_id = ? ORDER BY i.id DESC`,
    t.id,
  ).map(({ file_by, file_coach, ...i }) => ({
    ...i,
    canEdit: !!i.file && i.file !== 'pdf' && mayChangeFile(user, { coach_id: file_coach }, file_by),
    done: done[i.id] || {},
  }));
  const skills =
    t.kind === 'group' // a group has no skills
      ? []
      : all('SELECT id, name FROM skills WHERE team_id = ? ORDER BY id', t.id);
  return {
    ...who,
    manage: manages(user, t),
    sections: sectionOrder(t.sections),
    skills: skills.map(s => ({ ...s, levels: levels[s.id] || {} })),
    records: directory.on ? Object.fromEntries(who.speakers.map(s => [s.id, recordOf(s.id)])) : null,
    debates: items.filter(i => i.kind === 'debate'),
    materials: items.filter(i => i.kind === 'material'),
    homework: homeworkOf(t.id, shown, manages(user, t)),
  };
}

const routes = [
  {
    method: 'GET',
    path: '/api/teams/:team',
    access: 'user',
    handle: ({ user, params }) => teamView(user, teamFor(user, params.team)),
  },
];

module.exports = { routes };
