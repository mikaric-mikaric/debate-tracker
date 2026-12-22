'use strict';
// The References tab: PDF, Markdown and text files that a coach adds for their pupils, and that speakers add for their team.
// A speaker's file shows at once, with their name, to everyone in the team or group and the coach; the speaker, the coach and
// admins change or delete it. The coach chooses when pupils see each of the coach's own files: at once, from a set time, once
// each pupil ticks off a chosen debate or material, or both (the time, then the tick).
// Pupils see only what has been released to them; the coach and admins see every file and when it appears.
const path = require('node:path');
const { get, all, run, tx } = require('../db');
const { Fail, bad, denied, missing, idOf, FIELD } = require('./common');
const { teamFor, manages, managed, targetTeams, libraryOf, isSpeaker } = require('./access');
const { REF_TYPES, MAX_REF_MB, SHARE } = require('../public/rules.js');

const MAX = MAX_REF_MB * 1024 * 1024,
  MAX_REFS = 500, // in one team
  KEEP_LOOSE = 864e5; // an uploaded file that was never added to a team is deleted after a day
const tooBig = () => new Fail(413, 'This file is larger than 20 MB.');
// Anyone can sign up as a coach, so one person's uploads that were never added to a team are limited, and so is the
// number of files they send at the same time (each is held in memory until it is saved).
const MAX_LOOSE = 20,
  AT_ONCE = 2,
  sending = new Map(); // uploads in progress, by person
const loose = userId =>
  get('SELECT count(*) n FROM ref_files WHERE user_id = ? AND id NOT IN (SELECT file_id FROM refs)', userId).n;
// The teams a speaker adds a file to: only teams they are in
function ownTeams(user, list) {
  if (!Array.isArray(list) || !list.length || list.length > 200) throw bad('Choose at least one team.');
  return [...new Set(list.map(idOf))].map(id => {
    const t = teamFor(user, id);
    if (!isSpeaker(t.id, user.id)) throw denied();
    return t;
  });
}
const tooManyLoose = () =>
  new Fail(429, 'Too many files were uploaded without being added to a team. Try again tomorrow.');
const wrongKind = () => bad('Choose a PDF, Markdown (.md) or text (.txt) file.');

// What the browser says the file is called. Only the name is kept, never a folder.
function fileName(v) {
  const name = path.basename(String(v || '').replace(/\\/g, '/')).trim();
  if (!name) throw wrongKind();
  if (name.length > 200) throw bad('The file name is too long.');
  const type = /\.([a-z]+)$/i.exec(name)?.[1].toLowerCase();
  if (!type || !Object.hasOwn(REF_TYPES, type)) throw wrongKind();
  return { name, type };
}
// A PDF says so near its start. Text files must be readable text (UTF-8), so the page can show them.
function check(type, data) {
  if (!data.length) throw bad('This file is empty.');
  if (type === 'pdf') {
    if (!data.subarray(0, 1024).includes('%PDF-')) throw bad('This file is not a PDF.');
    return;
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
    if (text.includes('\0')) throw 0;
  } catch {
    throw bad('This text file could not be read. Save it as UTF-8 text and try again.');
  }
}
async function readBody(req) {
  if (Number(req.headers['content-length']) > MAX) throw tooBig();
  const parts = [];
  let n = 0;
  for await (const p of req) {
    n += p.length;
    if (n > MAX) throw tooBig();
    parts.push(p);
  }
  return Buffer.concat(parts);
}

// When a time was chosen: a moment in milliseconds, from the year 2000 to 10 years ahead
function moment(v) {
  if (v == null || v === '') return null;
  if (!Number.isSafeInteger(v) || v < 946684800000 || v > Date.now() + 10 * 365 * 864e5)
    throw bad('The date is not valid.');
  return v;
}
// The debate or material a file waits for. It must be in the same team.
function itemOf(v, teamId) {
  if (v == null || v === '') return null;
  const i = get('SELECT id, team_id FROM items WHERE id = ?', idOf(v));
  if (!i || i.team_id !== teamId) throw bad('Choose a debate or material from this team.');
  return i.id;
}
// share: '' for the team only, 'public' or 'users' to show it on the coach's page of shared materials too
const fields = b => {
  const share = b.share ?? '';
  if (!SHARE.includes(share)) throw bad('Choose who can see it.');
  return { title: FIELD.refTitle.optional(b.title), note: FIELD.refNote.optional(b.note), share };
};
const titleOfItem = i => (i.kind === 'debate' ? i.motion : i.comment || i.link);

// Since when a pupil sees a file, in milliseconds, or null while it is still hidden from them.
// ticked(itemId, userId) gives the day the pupil ticked off that debate or material, if they did.
function since(r, userId, now, ticked = tickedOne) {
  const from = r.at ?? r.created;
  if (r.at != null && r.at > now) return null;
  if (!r.after) return from;
  if (!r.item_id) return null; // the debate or material it waited for was deleted
  const day = ticked(r.item_id, userId);
  return day ? Math.max(from, Date.parse(day + 'T00:00:00Z')) : null;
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
const ROW = `SELECT r.*, f.name, f.type, f.size FROM refs r JOIN ref_files f ON f.id = r.file_id`;

// A learning material can be a reference file instead of a web link: one in this team's References tab, or one that
// the team's coach shares on their page. Pupils open it through the material whatever its date in References says.
const CHOICE = `${ROW} JOIN teams t ON t.id = r.team_id WHERE (r.team_id = ? OR (t.coach_id = ? AND r.by IS NULL AND r.share <> ''))`;
function fileChoices(t) {
  const seen = new Set();
  return all(`${CHOICE} ORDER BY r.team_id = ? DESC, r.id DESC`, t.id, t.coach_id, t.id)
    .filter(r => !seen.has(r.file_id) && seen.add(r.file_id)) // a file in several teams is offered once
    .map(r => ({ id: r.id, title: r.title, name: r.name, type: r.type }));
}
function materialFile(t, id) {
  const r = get(`${CHOICE} AND r.id = ?`, t.id, t.coach_id, idOf(id));
  if (!r) throw bad('Choose one of the files from the list.');
  return r;
}
// A speaker's file: seen by everyone in the team or group, by the coach and by admins. If the speaker leaves, it stays.
const seesOwn = (user, t, r) => manages(user, t) || r.by === user.id || isSpeaker(t.id, user.id);
const mayChange = (user, t, r) => manages(user, t) || (r.by != null && r.by === user.id);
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
    const pupils = all('SELECT user_id FROM team_speakers WHERE team_id = ?', t.id).map(p => p.user_id),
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
        itemTitle: item ? titleOfItem(item) : '',
        after: !!r.after,
        share: r.share,
        created: r.created,
        seen: pupils.filter(p => since(r, p, now, ticked) != null).length, // how many pupils see it now
        of: pupils.length,
      };
    });
  }
  return rows
    .filter(r => r.by == null || seesOwn(user, t, r))
    .map(r => ({ ...base(r), since: r.by == null ? since(r, user.id, now, ticked) : r.created }))
    .filter(r => r.since != null)
    .sort((a, b) => b.since - a.since || b.id - a.id);
}
// A file someone may open: the coach and admins always, a pupil once it is released to them
function refFor(user, id) {
  const r = get(`${ROW} WHERE r.id = ?`, idOf(id));
  if (!r) throw missing();
  const t = teamFor(user, r.team_id);
  if (r.by != null ? !seesOwn(user, t, r) : !manages(user, t) && since(r, user.id, Date.now()) == null) throw missing();
  return [r, t];
}
// Changing a file: the coach and admins, and the speaker who added it
function changing(user, id) {
  const [r, t] = refFor(user, id);
  if (!mayChange(user, t, r)) throw denied();
  return [r, t];
}
// The file's name for the Content-Disposition header: plain ASCII in quotes for old browsers, and the full name in UTF-8.
// encodeURIComponent leaves ' ( ) * as they are, but the header's encoding does not allow them.
const nameFor = name =>
  `filename="${name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name).replace(
    /['()*]/g,
    c => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
  )}`;
// Sends a reference file. A PDF opens in the browser; text files are shown by the page, or saved with ?download=1.
// No cache keeps it, and no other site can show it in a frame.
function sendFile(req, res, r) {
  const f = get('SELECT data FROM ref_files WHERE id = ?', r.file_id),
    save = new URL(req.url, 'http://x').searchParams.has('download'),
    inline = r.type === 'pdf' && !save;
  // The browser's own PDF viewer shows the file. It runs nothing from this site, so the page's script rules are not needed here.
  if (inline) res.removeHeader('Content-Security-Policy');
  res.writeHead(200, {
    'Content-Type': r.type === 'pdf' ? REF_TYPES.pdf : 'text/plain; charset=utf-8',
    'Content-Length': f.data.length,
    'Cache-Control': 'private, no-store',
    'X-Frame-Options': 'DENY',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; ${nameFor(r.name)}`,
  });
  res.end(req.method === 'HEAD' ? undefined : f.data);
}
const dropLoose = fileId => run('DELETE FROM ref_files WHERE id = ? AND id NOT IN (SELECT file_id FROM refs)', fileId);
function cleanup() {
  run('DELETE FROM ref_files WHERE uploaded < ? AND id NOT IN (SELECT file_id FROM refs)', Date.now() - KEEP_LOOSE);
}

const routes = [
  {
    method: 'GET',
    path: /^\/api\/teams\/(\d+)\/references$/,
    access: 'user',
    handle: ({ user, params }) => ({ refs: list(user, teamFor(user, params[1])) }),
  },
  // Step 1: the file itself. Its name comes in the address, as ?name=...
  {
    method: 'POST',
    path: /^\/api\/ref-files$/,
    access: 'user',
    handle: async ({ req, user }) => {
      const { name, type } = fileName(new URL(req.url, 'http://x').searchParams.get('name'));
      if (loose(user.id) >= MAX_LOOSE) throw tooManyLoose();
      if ((sending.get(user.id) || 0) >= AT_ONCE) throw new Fail(429, 'Wait until your other uploads have finished.');
      sending.set(user.id, (sending.get(user.id) || 0) + 1);
      let data;
      try {
        data = await readBody(req);
      } finally {
        if (sending.get(user.id) > 1) sending.set(user.id, sending.get(user.id) - 1);
        else sending.delete(user.id);
      }
      check(type, data);
      if (loose(user.id) >= MAX_LOOSE) throw tooManyLoose(); // checked again: others may have arrived meanwhile
      const id = Number(
        run(
          'INSERT INTO ref_files (user_id, name, type, size, data, uploaded) VALUES (?, ?, ?, ?, ?, ?)',
          user.id,
          name,
          type,
          data.length,
          data,
          Date.now(),
        ).lastInsertRowid,
      );
      return { id, name, type, size: data.length };
    },
    body: 'file',
  },
  // Step 2: the file goes into one or more teams, with its title and when pupils see it
  {
    method: 'POST',
    path: /^\/api\/references$/,
    access: 'user',
    handle: ({ user, data }) => {
      // A speaker adds files only to their own teams, with no date or debate to wait for
      const pupil = user.role === 'speaker';
      if (pupil) {
        data.at = null;
        data.item = null;
      }
      const teams = pupil ? ownTeams(user, data.teams) : targetTeams(user, data.teams),
        f = get('SELECT id, user_id, name FROM ref_files WHERE id = ?', idOf(data.file));
      if (!f || (f.user_id !== user.id && user.role !== 'admin')) throw bad('Choose the file again.');
      const v = fields(data),
        at = moment(data.at),
        waits = data.item != null && data.item !== '';
      if (waits && teams.length > 1)
        throw bad('A file that waits for a debate or material can be added to one team at a time.');
      const item = waits ? itemOf(data.item, teams[0].id) : null;
      for (const t of teams)
        if (get('SELECT count(*) n FROM refs WHERE team_id = ?', t.id).n >= MAX_REFS)
          throw bad('This team has too many reference files. Delete some first.');
      const title = v.title || f.name.replace(/\.[^.]+$/, '');
      tx(() =>
        teams.forEach(t => {
          run(
            'INSERT INTO refs (team_id, file_id, title, note, at, item_id, after, share, created, by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            t.id,
            f.id,
            title,
            v.note,
            at,
            item,
            waits ? 1 : 0,
            v.share,
            Date.now(),
            pupil ? user.id : null,
          );
          if (v.share) libraryOf(pupil ? user.id : t.coach_id);
        }),
      );
      return {};
    },
  },
  {
    method: 'PATCH',
    path: /^\/api\/references\/(\d+)$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const [r, t] = changing(user, params[1]);
      if (r.by != null) {
        data.at = null; // a speaker's file shows at once
        data.item = null;
      }
      const v = fields(data),
        waits = data.item != null && data.item !== '';
      run(
        'UPDATE refs SET title = ?, note = ?, at = ?, item_id = ?, after = ?, share = ? WHERE id = ?',
        v.title || r.title,
        v.note,
        moment(data.at),
        waits ? itemOf(data.item, t.id) : null,
        waits ? 1 : 0,
        v.share,
        r.id,
      );
      if (v.share) libraryOf(r.by ?? t.coach_id);
      return {};
    },
  },
  // A Markdown or text file's new text, from the editor on the page. A file in several teams changes in all of them.
  {
    method: 'PUT',
    path: /^\/api\/references\/(\d+)\/text$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const [r] = changing(user, params[1]);
      if (r.type === 'pdf') throw bad('Only Markdown and text files can be edited.');
      if (typeof data.text !== 'string') throw bad('The request was not valid.');
      const bytes = Buffer.from(data.text, 'utf8');
      if (bytes.length > MAX) throw tooBig();
      check(r.type, bytes);
      run('UPDATE ref_files SET data = ?, size = ? WHERE id = ?', bytes, bytes.length, r.file_id);
      return {};
    },
    body: 'long',
  },
  {
    method: 'DELETE',
    path: /^\/api\/references\/(\d+)$/,
    access: 'user',
    handle: ({ user, params }) => {
      const [r] = changing(user, params[1]);
      tx(() => {
        run('DELETE FROM refs WHERE id = ?', r.id);
        dropLoose(r.file_id); // the file goes too, unless another team still has it
      });
      return {};
    },
  },
  // The files a learning material of this team can be, for the coach's list of suggestions
  {
    method: 'GET',
    path: /^\/api\/teams\/(\d+)\/material-files$/,
    access: 'user',
    handle: ({ user, params }) => ({ files: fileChoices(managed(user, params[1])) }),
  },
  // The file of a learning material, for anyone in its team
  {
    method: 'GET',
    path: /^\/api\/items\/(\d+)\/file$/,
    access: 'user',
    handle: ({ req, res, user, params }) => {
      const i = get('SELECT team_id, ref_id FROM items WHERE id = ?', idOf(params[1]));
      if (!i) throw missing();
      teamFor(user, i.team_id);
      const r = i.ref_id && get(`${ROW} WHERE r.id = ?`, i.ref_id);
      if (!r) throw missing();
      return sendFile(req, res, r);
    },
  },
  // The file. A PDF opens in the browser; text files are shown by the page, or saved with ?download=1.
  {
    method: 'GET',
    path: /^\/api\/references\/(\d+)\/file$/,
    access: 'user',
    handle: ({ req, res, user, params }) => sendFile(req, res, refFor(user, params[1])[0]),
  },
];

module.exports = { routes, cleanup, sendFile, ROW, materialFile };
