'use strict';
// Someone's page of shared materials: a coach's debates, materials and reference files, or a speaker's files
const { get, all, run, idList } = require('../db');
const { missing } = require('../errors');
const { idOf } = require('../checks');
const { ROW, sendFile } = require('../references/files');
const { newKey, signedIn, canSee } = require('./visibility');

// A reference file is on someone's page when it is in a team they coach and the coach added it, or when they added it as a speaker
const OWNS = '((t.coach_id = ? AND r.by IS NULL) OR r.by = ?)';
// The first of each kind, by what keyOf gives. The same thing added to several teams shows once.
function once(rows, keyOf) {
  const seen = new Set();
  return rows.filter(r => !seen.has(keyOf(r)) && seen.add(keyOf(r)));
}
const ownerOf = key => {
  const owner = get('SELECT id, name, role FROM users WHERE library = ?', key);
  if (!owner) throw missing();
  return owner;
};
// The page belongs to the coach of the teams the things are in. Signed-in people also see what is shared with 'users'.
function library(user, key) {
  const owner = ownerOf(key),
    levels = idList(signedIn(user) ? ['public', 'users'] : ['public']),
    now = Date.now();
  const items = once(
    all(
      `SELECT i.id, i.kind, i.link, i.motion, i.comment, f.type file FROM items i JOIN teams t ON t.id = i.team_id
      LEFT JOIN refs r ON r.id = i.ref_id LEFT JOIN ref_files f ON f.id = r.file_id
      WHERE t.coach_id = ? AND i.share IN (SELECT value FROM json_each(?)) ORDER BY i.id DESC`,
      owner.id,
      levels,
    ),
    i => JSON.stringify([i.kind, i.link, i.motion, i.comment]),
  );
  // A reference file shows from its date and time, if it has one. Waiting for a debate is only for pupils.
  const refs = once(
    all(
      `${ROW} JOIN teams t ON t.id = r.team_id WHERE ${OWNS} AND r.share IN (SELECT value FROM json_each(?))
      AND (r.at IS NULL OR r.at <= ?) ORDER BY r.id DESC`,
      owner.id,
      owner.id,
      levels,
      now,
    ),
    r => r.file_id,
  ).map(r => ({ id: r.id, title: r.title, note: r.note, name: r.name, type: r.type, size: r.size }));
  // People who are not signed in learn how much more there is, so they know signing in shows more
  const hidden = signedIn(user)
    ? 0
    : get(
        `SELECT (SELECT count(DISTINCT i.kind || i.link || i.motion || i.comment) FROM items i JOIN teams t ON t.id = i.team_id
          WHERE t.coach_id = ? AND i.share = 'users') +
        (SELECT count(DISTINCT r.file_id) FROM refs r JOIN teams t ON t.id = r.team_id
          WHERE ${OWNS} AND r.share = 'users' AND (r.at IS NULL OR r.at <= ?)) n`,
        owner.id,
        owner.id,
        owner.id,
        now,
      ).n;
  const ofKind = kind => items.filter(i => i.kind === kind).map(i => ({ ...i, kind: undefined }));
  return {
    coach: owner.name,
    speaker: owner.role === 'speaker', // a speaker's page has only their files
    debates: ofKind('debate'),
    materials: ofKind('material'),
    refs,
    hidden,
    signedIn: signedIn(user),
  };
}

const routes = [
  // A new link for the page, so the old one stops working
  {
    method: 'POST',
    path: '/api/me/library',
    access: 'user',
    handle: ({ user }) => {
      const library = newKey();
      run('UPDATE users SET library = ? WHERE id = ?', library, user.id);
      return { library };
    },
  },
  {
    method: 'GET',
    path: '/api/public/library/:key',
    access: 'public',
    handle: ({ user, params }) => library(user, params.key),
  },
  {
    method: 'GET',
    path: '/api/public/library/:key/files/:ref',
    access: 'public',
    handle: ctx => {
      const { user, params } = ctx;
      const owner = ownerOf(params.key),
        r = get(
          `${ROW} JOIN teams t ON t.id = r.team_id WHERE r.id = ? AND ${OWNS} AND r.share <> '' AND (r.at IS NULL OR r.at <= ?)`,
          idOf(params.ref),
          owner.id,
          owner.id,
          Date.now(),
        );
      if (!r) throw missing();
      canSee(r.share, user);
      return sendFile(ctx, r);
    },
  },
  // The file of a shared learning material. Sharing the material shares its file too.
  {
    method: 'GET',
    path: '/api/public/library/:key/items/:item/file',
    access: 'public',
    handle: ctx => {
      const { user, params } = ctx;
      const owner = ownerOf(params.key),
        i = get(
          `SELECT i.share, i.ref_id FROM items i JOIN teams t ON t.id = i.team_id
          WHERE i.id = ? AND t.coach_id = ? AND i.share <> '' AND i.ref_id IS NOT NULL`,
          idOf(params.item),
          owner.id,
        );
      const r = i && get(`${ROW} WHERE r.id = ?`, i.ref_id);
      if (!r) throw missing();
      canSee(i.share, user);
      return sendFile(ctx, r);
    },
  },
];

module.exports = { routes };
