'use strict';
// Sharing outside the team. A speaker shares one speech at a time, through a link with a secret part. A coach shares
// debates, materials and reference files, which all show on one page of theirs, also through a secret link.
// Each thing is shared with anyone who has the link ('public'), or only with people signed in to this site ('users').
// Visitors may comment on a shared speech if its speaker allows it; guests who are not signed in give a name.
const crypto = require('node:crypto');
const { get, all, run } = require('../db');
const { Fail, bad, denied, missing, idOf, FIELD } = require('./common');
const { mayOn, speechOf } = require('./access');
const { ipOf, attempts, addAttempt } = require('./sessions');
const { sendFile, ROW } = require('./refs');
const { SHARE } = require('../public/rules.js');

const MAX_VISITOR_COMMENTS = 300,
  COMMENTS_PER_WINDOW = 10; // from one visitor or address in 15 minutes
const newKey = () => crypto.randomBytes(18).toString('base64url');
const shareOf = v => {
  v = v ?? '';
  if (!SHARE.includes(v)) throw bad('Choose who can see it.');
  return v;
};
const signedIn = user => !!user && !user.must_change;
// Whether this person may see something shared this way. Not shared at all is not found, never "sign in".
function canSee(share, user) {
  if (share === 'public' || (share === 'users' && signedIn(user))) return;
  if (share === 'users') throw new Fail(401, 'Sign in to see this.');
  throw missing();
}

/* ---------- speeches ---------- */
function sharedSpeech(user, key) {
  const s = get("SELECT * FROM speeches WHERE share_key = ? AND share <> '' AND status = 'done'", String(key));
  if (!s) throw missing();
  canSee(s.share, user);
  return s;
}
// Comments from outside the team. The speaker, their coaches and admins remove any; a signed-in visitor removes their own.
function visitorsOf(s, user) {
  const mod = signedIn(user) && mayOn(user, s.user_id).details;
  return all('SELECT id, user_id, name, text, created FROM visitor_comments WHERE speech_id = ? ORDER BY id', s.id).map(
    c => ({
      id: c.id,
      name: c.name,
      text: c.text,
      created: c.created,
      guest: c.user_id == null,
      mine: !!user && c.user_id === user.id,
      can: mod || (!!user && c.user_id === user.id),
    }),
  );
}
// What the team sees about a speech's sharing
const shareInfo = s => ({ share: s.share, guests: !!s.guests, key: s.share ? s.share_key : null });

/* ---------- a coach's materials, and a speaker's files ---------- */
// A reference file is on someone's page when it is in a team they coach and the coach added it, or when they added it as a speaker
const OWNS = '((t.coach_id = ? AND r.by IS NULL) OR r.by = ?)';
// The page belongs to the coach of the teams the things are in. Signed-in people also see what is shared with 'users'.
function library(user, key) {
  const owner = get('SELECT id, name, role FROM users WHERE library = ?', String(key));
  if (!owner) throw missing();
  const levels = JSON.stringify(signedIn(user) ? ['public', 'users'] : ['public']),
    now = Date.now();
  const once = (rows, keyOf) => {
    const seen = new Set();
    return rows.filter(r => !seen.has(keyOf(r)) && seen.add(keyOf(r)));
  };
  const items = once(
    all(
      `SELECT i.id, i.kind, i.link, i.motion, i.comment, f.type file FROM items i JOIN teams t ON t.id = i.team_id
      LEFT JOIN refs r ON r.id = i.ref_id LEFT JOIN ref_files f ON f.id = r.file_id
      WHERE t.coach_id = ? AND i.share IN (SELECT value FROM json_each(?)) ORDER BY i.id DESC`,
      owner.id,
      levels,
    ),
    i => JSON.stringify([i.kind, i.link, i.motion, i.comment]), // the same thing added to several teams shows once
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
  return {
    owner,
    view: {
      coach: owner.name,
      speaker: owner.role === 'speaker', // a speaker's page has only their files
      debates: items.filter(i => i.kind === 'debate').map(({ kind, ...i }) => i), // eslint-disable-line no-unused-vars
      materials: items.filter(i => i.kind === 'material').map(({ kind, ...i }) => i), // eslint-disable-line no-unused-vars
      refs,
      hidden,
    },
  };
}

const routes = [
  // The speaker (or an admin) shares a speech, stops sharing it, or makes a new link so the old one stops working
  {
    method: 'PUT',
    path: /^\/api\/speeches\/(\d+)\/share$/,
    access: 'user',
    handle: ({ user, params, data }) => {
      const s = speechOf(user, params[1], 'owner'),
        share = shareOf(data.share);
      if (share && s.status !== 'done') throw bad('This speech has no transcript yet.');
      const key = share && (!s.share_key || data.renew) ? newKey() : s.share_key;
      run(
        'UPDATE speeches SET share = ?, share_key = ?, guests = ? WHERE id = ?',
        share,
        key,
        data.guests ? 1 : 0,
        s.id,
      );
      return shareInfo(get('SELECT * FROM speeches WHERE id = ?', s.id));
    },
  },
  // A shared speech: its details, the transcript and the visitors' comments. Not the notes or the team's comments.
  {
    method: 'GET',
    path: /^\/api\/public\/speeches\/([\w-]+)$/,
    access: 'public',
    handle: ({ user, params }) => {
      const s = sharedSpeech(user, params[1]);
      return {
        speaker: get('SELECT name FROM users WHERE id = ?', s.user_id).name,
        tournament: s.tournament,
        tdate: s.tournament_date,
        round: s.round,
        position: s.position,
        result: s.result,
        points: s.points,
        motion: s.motion,
        seconds: s.seconds,
        words: s.words,
        transcript: s.transcript,
        share: s.share,
        guests: !!s.guests,
        comments: visitorsOf(s, user),
        signedIn: signedIn(user),
        team: signedIn(user) && mayOn(user, s.user_id).read, // they can also open it in the team
      };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/public\/speeches\/([\w-]+)\/comments$/,
    access: 'public',
    handle: ({ req, user, params, data }) => {
      const s = sharedSpeech(user, params[1]);
      if (!s.guests) throw bad('Comments are turned off for this speech.');
      const who = signedIn(user) ? 'u' + user.id : 'ip' + ipOf(req),
        k = 'visit|' + who;
      if (attempts(k) >= COMMENTS_PER_WINDOW) throw new Fail(429, 'Too many comments. Try again in 15 minutes.');
      const name = signedIn(user) ? user.name : FIELD.visitorName(data.name),
        text = FIELD.comment(data.text);
      if (get('SELECT count(*) n FROM visitor_comments WHERE speech_id = ?', s.id).n >= MAX_VISITOR_COMMENTS)
        throw bad('This speech has too many comments.');
      addAttempt(k);
      run(
        'INSERT INTO visitor_comments (speech_id, user_id, name, text, created) VALUES (?, ?, ?, ?, ?)',
        s.id,
        signedIn(user) ? user.id : null,
        name,
        text,
        Date.now(),
      );
      return {};
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/visitor-comments\/(\d+)$/,
    access: 'user',
    handle: ({ user, params }) => {
      const c = get('SELECT * FROM visitor_comments WHERE id = ?', idOf(params[1]));
      if (!c) throw missing();
      const s = get('SELECT user_id FROM speeches WHERE id = ?', c.speech_id),
        may = mayOn(user, s.user_id);
      if (c.user_id !== user.id && !may.details) throw may.read ? denied() : missing();
      run('DELETE FROM visitor_comments WHERE id = ?', c.id);
      return {};
    },
  },

  // A coach's page of shared materials: made when they first share something; a new link stops the old one
  {
    method: 'POST',
    path: /^\/api\/me\/library$/,
    access: 'user',
    handle: ({ user }) => {
      const library = newKey();
      run('UPDATE users SET library = ? WHERE id = ?', library, user.id);
      return { library };
    },
  },
  {
    method: 'GET',
    path: /^\/api\/public\/library\/([\w-]+)$/,
    access: 'public',
    handle: ({ user, params }) => ({ ...library(user, params[1]).view, signedIn: signedIn(user) }),
  },
  {
    method: 'GET',
    path: /^\/api\/public\/library\/([\w-]+)\/files\/(\d+)$/,
    access: 'public',
    handle: ({ req, res, user, params }) => {
      const owner = get('SELECT id FROM users WHERE library = ?', params[1]);
      const r =
        owner &&
        get(
          `${ROW} JOIN teams t ON t.id = r.team_id WHERE r.id = ? AND ${OWNS} AND r.share <> '' AND (r.at IS NULL OR r.at <= ?)`,
          idOf(params[2]),
          owner.id,
          owner.id,
          Date.now(),
        );
      if (!r) throw missing();
      canSee(r.share, user);
      return sendFile(req, res, r);
    },
  },
  // The file of a shared learning material. Sharing the material shares its file too.
  {
    method: 'GET',
    path: /^\/api\/public\/library\/([\w-]+)\/items\/(\d+)\/file$/,
    access: 'public',
    handle: ({ req, res, user, params }) => {
      const owner = get('SELECT id FROM users WHERE library = ?', params[1]);
      const i =
        owner &&
        get(
          `SELECT i.share, i.ref_id FROM items i JOIN teams t ON t.id = i.team_id
          WHERE i.id = ? AND t.coach_id = ? AND i.share <> '' AND i.ref_id IS NOT NULL`,
          idOf(params[2]),
          owner.id,
        );
      const r = i && get(`${ROW} WHERE r.id = ?`, i.ref_id);
      if (!r) throw missing();
      canSee(i.share, user);
      return sendFile(req, res, r);
    },
  },
];

module.exports = { routes, shareOf, shareInfo, visitorsOf };
