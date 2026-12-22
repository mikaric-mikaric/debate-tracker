'use strict';
// The References tab: PDF, Markdown and text files that a coach adds for their pupils, and that speakers add for their team.
// A speaker's file shows at once, with their name, to everyone in the team or group and the coach; the speaker, the coach and
// admins change or delete it. The coach chooses when pupils see each of the coach's own files: at once, from a set time, once
// each pupil ticks off a chosen debate or material, or both (the time, then the tick).
// Pupils see only what has been released to them; the coach and admins see every file and when it appears.
const { get, all, run, tx } = require('../db');
const { bad, denied, missing } = require('../errors');
const { idOf, moment, shareOf, FIELD } = require('../checks');
const { ensureLibrary } = require('../sharing/visibility');
const { teamFor, manages, targetTeams, isSpeaker, pupilsOf } = require('../teams/access');
const { startOf } = require('../util/days');
const { titleOf } = require('../util/titles');
const { receive, changeText, ROW, sendFile, dropLoose } = require('./files');

const MAX_REFS = 500; // in one team

/* ---------- what a request says ---------- */
// The teams a speaker adds a file to: only teams they are in
function ownTeams(user, list) {
  if (!Array.isArray(list) || !list.length || list.length > 200) throw bad('Choose at least one team.');
  return [...new Set(list.map(idOf))].map(id => {
    const t = teamFor(user, id);
    if (!isSpeaker(t.id, user.id)) throw denied();
    return t;
  });
}
// The debate or material a file waits for. It must be in the same team.
function itemOf(v, teamId) {
  if (v == null || v === '') return null;
  const i = get('SELECT id, team_id FROM items WHERE id = ?', idOf(v));
  if (!i || i.team_id !== teamId) throw bad('Choose a debate or material from this team.');
  return i.id;
}
// share: '' for the team only, 'public' or 'users' to show it on the coach's page of shared materials too
const fields = b => ({
  title: FIELD.refTitle.optional(b.title),
  note: FIELD.refNote.optional(b.note),
  share: shareOf(b.share),
});
// When pupils see the file: at a time, after an item, both or neither. A speaker's own file always shows at once.
function release(b, atOnce, teams) {
  const waits = !atOnce && b.item != null && b.item !== '';
  if (waits && teams.length > 1)
    throw bad('A file that waits for a debate or material can be added to one team at a time.');
  return { at: atOnce ? null : moment(b.at), item: waits ? itemOf(b.item, teams[0].id) : null, waits: waits ? 1 : 0 };
}

/* ---------- who sees what ---------- */
// Since when a pupil sees a file, in milliseconds, or null while it is still hidden from them.
// ticked(itemId, userId) gives the day the pupil ticked off that debate or material, if they did.
function since(r, userId, now, ticked = tickedOne) {
  const from = r.at ?? r.created;
  if (r.at != null && r.at > now) return null;
  if (!r.after) return from;
  if (!r.item_id) return null; // the debate or material it waited for was deleted
  const day = ticked(r.item_id, userId);
  return day ? Math.max(from, startOf(day)) : null;
}
const tickedOne = (itemId, userId) =>
  get('SELECT date FROM completions WHERE item_id = ? AND user_id = ?', itemId, userId)?.date;
// The same for a whole list: every tick in the team is read once, not once for each file and pupil
function tickedIn(teamId) {
  const days = new Map(
    all(
      'SELECT c.item_id, c.user_id, c.date FROM completions c JOIN items i ON i.id = c.item_id WHERE i.team_id = ?',
      teamId,
    ).map(c => [c.item_id + '|' + c.user_id, c.date]),
  );
  return (itemId, userId) => days.get(itemId + '|' + userId);
}
const mayChange = (user, t, r) => manages(user, t) || (r.by != null && r.by === user.id);
// A file someone may open: the coach and admins always, a pupil once it is released to them
function refFor(user, id) {
  const r = get(`${ROW} WHERE r.id = ?`, idOf(id));
  if (!r) throw missing();
  const t = teamFor(user, r.team_id);
  if (r.by == null && !manages(user, t) && since(r, user.id, Date.now()) == null) throw missing();
  return [r, t];
}
// Changing a file: the coach and admins, and the speaker who added it
function changing(user, id) {
  const [r, t] = refFor(user, id);
  if (!mayChange(user, t, r)) throw denied();
  return [r, t];
}

/* ---------- the list ---------- */
function list(user, t) {
  const now = Date.now(),
    rows = all(`${ROW} WHERE r.team_id = ? ORDER BY r.id DESC`, t.id),
    ticked = tickedIn(t.id),
    names = new Map(
      // Of everyone who added a file here, also those who have left the team since
      all('SELECT id, name FROM users WHERE id IN (SELECT by FROM refs WHERE team_id = ?)', t.id).map(u => [
        u.id,
        u.name,
      ]),
    );
  const base = r => ({
    id: r.id,
    title: r.title,
    note: r.note,
    name: r.name,
    type: r.type,
    size: r.size,
    by: r.by == null ? null : { id: r.by, name: names.get(r.by) || '' },
    can: mayChange(user, t, r),
    share: r.share,
  });
  if (manages(user, t)) {
    const pupils = pupilsOf(t.id),
      items = new Map(
        all('SELECT id, kind, motion, comment, link FROM items WHERE team_id = ?', t.id).map(i => [i.id, i]),
      );
    return rows.map(r => {
      const item = r.item_id && items.get(r.item_id);
      return {
        ...base(r),
        at: r.at,
        item: r.item_id,
        itemKind: item ? item.kind : null,
        itemTitle: item ? titleOf(item) : '',
        after: !!r.after,
        share: r.share,
        created: r.created,
        seen: pupils.filter(p => since(r, p, now, ticked) != null).length, // how many pupils see it now
        of: pupils.length,
      };
    });
  }
  return rows
    .map(r => ({ ...base(r), since: r.by == null ? since(r, user.id, now, ticked) : r.created }))
    .filter(r => r.since != null)
    .sort((a, b) => b.since - a.since || b.id - a.id);
}

const routes = [
  {
    method: 'GET',
    path: '/api/teams/:team/references',
    access: 'user',
    handle: ({ user, params }) => ({ refs: list(user, teamFor(user, params.team)) }),
  },
  // Step 1: the file itself. Its name comes in the address, as ?name=...
  {
    method: 'POST',
    path: '/api/ref-files',
    access: 'user',
    handle: ({ req, user, query }) => receive(req, user, query.get('name')),
    body: 'file',
  },
  // Step 2: the file goes into one or more teams, with its title and when pupils see it
  {
    method: 'POST',
    path: '/api/references',
    access: 'user',
    handle: ({ user, data }) => {
      // A speaker adds files only to their own teams, with no date or debate to wait for
      const speaker = user.role === 'speaker',
        teams = speaker ? ownTeams(user, data.teams) : targetTeams(user, data.teams),
        f = get('SELECT id, user_id, name FROM ref_files WHERE id = ?', idOf(data.file));
      if (!f || (f.user_id !== user.id && user.role !== 'admin')) throw bad('Choose the file again.');
      const v = fields(data),
        shows = release(data, speaker, teams);
      for (const t of teams)
        if (get('SELECT count(*) n FROM refs WHERE team_id = ?', t.id).n >= MAX_REFS)
          throw bad('This team has too many reference files. Delete some first.');
      const title = v.title || f.name.replace(/\.[^.]+$/, '');
      tx(() => {
        for (const t of teams) {
          run(
            'INSERT INTO refs (team_id, file_id, title, note, at, item_id, after, share, created, by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            t.id,
            f.id,
            title,
            v.note,
            shows.at,
            shows.item,
            shows.waits,
            v.share,
            Date.now(),
            speaker ? user.id : null,
          );
          if (v.share) ensureLibrary(speaker ? user.id : t.coach_id);
        }
      });
      return {};
    },
  },
  {
    method: 'PATCH',
    path: '/api/references/:ref',
    access: 'user',
    handle: ({ user, params, data }) => {
      const [r, t] = changing(user, params.ref),
        v = fields(data),
        shows = release(data, r.by != null, [t]);
      run(
        'UPDATE refs SET title = ?, note = ?, at = ?, item_id = ?, after = ?, share = ? WHERE id = ?',
        v.title || r.title,
        v.note,
        shows.at,
        shows.item,
        shows.waits,
        v.share,
        r.id,
      );
      if (v.share) ensureLibrary(r.by ?? t.coach_id);
      return {};
    },
  },
  // A Markdown or text file's new text, from the editor on the page. A file in several teams changes in all of them.
  {
    method: 'PUT',
    path: '/api/references/:ref/text',
    access: 'user',
    handle: ({ user, params, data }) => {
      const [r] = changing(user, params.ref);
      if (r.type === 'pdf') throw bad('Only Markdown and text files can be edited.');
      if (typeof data.text !== 'string') throw bad('The request was not valid.');
      changeText(r.file_id, r.type, data.text);
      return {};
    },
    body: 'long',
  },
  {
    method: 'DELETE',
    path: '/api/references/:ref',
    access: 'user',
    handle: ({ user, params }) => {
      const [r] = changing(user, params.ref);
      tx(() => {
        run('DELETE FROM refs WHERE id = ?', r.id);
        dropLoose(r.file_id); // the file goes too, unless another team still has it
      });
      return {};
    },
  },
  // The file. A PDF opens in the browser; text files are shown by the page, or saved with ?download=1.
  {
    method: 'GET',
    path: '/api/references/:ref/file',
    access: 'user',
    handle: ctx => sendFile(ctx, refFor(ctx.user, ctx.params.ref)[0]),
  },
];

module.exports = { routes };
