'use strict';
// A learning material can be a reference file instead of a web link: one in this team's References tab, or one that
// the team's coach shares on their page. Pupils open it through the material whatever its date in References says.
const { get, all } = require('../db');
const { bad, missing } = require('../errors');
const { idOf } = require('../checks');
const { teamFor, managed } = require('../teams/access');
const { ROW, sendFile } = require('./files');

const CHOICE = `${ROW} JOIN teams t ON t.id = r.team_id WHERE (r.team_id = ? OR (t.coach_id = ? AND r.by IS NULL AND r.share <> ''))`;
function fileChoices(t) {
  const seen = new Set();
  return all(`${CHOICE} ORDER BY r.team_id = ? DESC, r.id DESC`, t.id, t.coach_id, t.id)
    .filter(r => !seen.has(r.file_id) && seen.add(r.file_id)) // a file in several teams is offered once
    .map(r => ({ id: r.id, title: r.title, name: r.name, type: r.type }));
}
// The file with this id, if the team may use it
function choiceOf(t, id) {
  const r = get(`${CHOICE} AND r.id = ?`, t.id, t.coach_id, idOf(id));
  if (!r) throw bad('Choose one of the files from the list.');
  return r;
}

const routes = [
  // The files a learning material of this team can be, for the coach's list of suggestions
  {
    method: 'GET',
    path: '/api/teams/:team/material-files',
    access: 'user',
    handle: ({ user, params }) => ({ files: fileChoices(managed(user, params.team)) }),
  },
  // The file of a learning material, for anyone in its team
  {
    method: 'GET',
    path: '/api/items/:item/file',
    access: 'user',
    handle: ctx => {
      const { user, params } = ctx;
      const i = get('SELECT team_id, ref_id FROM items WHERE id = ?', idOf(params.item));
      if (!i) throw missing();
      teamFor(user, i.team_id);
      const r = i.ref_id && get(`${ROW} WHERE r.id = ?`, i.ref_id);
      if (!r) throw missing();
      return sendFile(ctx, r);
    },
  },
];

module.exports = { choiceOf, routes };
