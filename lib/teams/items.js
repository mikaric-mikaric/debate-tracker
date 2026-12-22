'use strict';
// Debates to watch and learning materials, and who has finished them
const { run, tx } = require('../db');
const { bad } = require('../errors');
const { link, anyDate, date, shareOf, FIELD } = require('../checks');
const { choiceOf } = require('../references/material-files');
const { ensureLibrary } = require('../sharing/visibility');
const { row, managedRow, targetTeams, pupilFor } = require('./access');

// share: '' for the team only, 'public' or 'users' to show it on the coach's page of shared materials too
// A learning material with a file has the file's id in b.file; its link holds the file's title, checked per team in withFile
const fileOf = (kind, b) => (kind === 'material' && b.file != null && b.file !== '' ? b.file : null);
function itemFields(kind, b) {
  return [
    fileOf(kind, b) ? '' : link(b.link, kind === 'debate'),
    kind === 'debate' ? FIELD.motion(b.motion) : '',
    FIELD.comment.optional(b.comment),
    b.due ? anyDate(b.due) : '',
    shareOf(b.share),
  ];
}
// The fields for one team: a file must be one that this team may use, and its title becomes the material's link text
function withFile(kind, b, f, t) {
  const id = fileOf(kind, b);
  if (!id) return [...f, null];
  const r = choiceOf(t, id);
  return [r.title.slice(0, 2000), ...f.slice(1), r.id];
}

const routes = [
  {
    method: 'POST',
    path: '/api/items',
    access: 'user',
    handle: ({ user, data }) => {
      const teams = targetTeams(user, data.teams);
      if (!['debate', 'material'].includes(data.kind)) throw bad('Unknown kind of item.');
      const f = itemFields(data.kind, data);
      tx(() =>
        teams.forEach(t => {
          run(
            'INSERT INTO items (team_id, kind, link, motion, comment, due, share, ref_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            t.id,
            data.kind,
            ...withFile(data.kind, data, f, t),
          );
          if (f[4]) ensureLibrary(t.coach_id);
        }),
      );
      return {};
    },
  },
  {
    method: 'PATCH',
    path: '/api/items/:item',
    access: 'user',
    handle: ({ user, params, data }) => {
      const [i, t] = managedRow('items', user, params.item);
      const f = itemFields(i.kind, data);
      run(
        'UPDATE items SET link = ?, motion = ?, comment = ?, due = ?, share = ?, ref_id = ? WHERE id = ?',
        ...withFile(i.kind, data, f, t),
        i.id,
      );
      if (f[4]) ensureLibrary(t.coach_id);
      return {};
    },
  },
  {
    method: 'DELETE',
    path: '/api/items/:item',
    access: 'user',
    handle: ({ user, params }) => {
      const [i] = managedRow('items', user, params.item);
      run('DELETE FROM items WHERE id = ?', i.id);
      return {};
    },
  },
  // Speakers for themselves; the coach and admins for either speaker
  {
    method: 'PUT',
    path: '/api/items/:item/done/:user',
    access: 'user',
    handle: ({ user, params, data }) => {
      const [i, t] = row('items', user, params.item),
        who = pupilFor(user, t, params.user);
      if (data.date === null) run('DELETE FROM completions WHERE item_id = ? AND user_id = ?', i.id, who);
      else
        run(
          'INSERT INTO completions VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET date = excluded.date',
          i.id,
          who,
          date(data.date),
        );
      return {};
    },
  },
];

module.exports = { routes };
