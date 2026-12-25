'use strict';
// Sharing one speech outside the team, through a link. Visitors may comment on it if its speaker allows it; guests who are
// not signed in give a name.
const { get, all, run } = require('../db');
const { bad, denied, missing } = require('../errors');
const { idOf, shareOf, FIELD } = require('../checks');
const { ipOf } = require('../accounts/sessions');
const tries = require('../accounts/tries');
const { pointsOf } = require('../speeches/details');
const { mayOn, speechOf } = require('../teams/access');
const { newKey, signedIn, canSee } = require('./visibility');

const MAX_VISITOR_COMMENTS = 300, // on one speech
  COMMENTS_PER_WINDOW = 10; // from one visitor or address in 15 minutes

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

const routes = [
  // The speaker (or an admin) shares a speech, stops sharing it, or makes a new link so the old one stops working
  {
    method: 'PUT',
    path: '/api/speeches/:speech/share',
    access: 'user',
    handle: ({ user, params, data }) => {
      const s = speechOf(user, params.speech, 'owner'),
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
    path: '/api/public/speeches/:key',
    access: 'public',
    handle: ({ user, params }) => {
      const s = sharedSpeech(user, params.key);
      return {
        speaker: s.guest ? s.guest_name : get('SELECT name FROM users WHERE id = ?', s.user_id).name,
        byGuest: !!s.guest, // uploaded by someone without an account, who may have typed no name
        tournament: s.tournament,
        tdate: s.tournament_date,
        round: s.round,
        position: s.position,
        result: s.result,
        points: pointsOf(s),
        motion: s.motion,
        seconds: s.seconds,
        words: s.words,
        transcript: s.transcript,
        share: s.share,
        guests: !!s.guests,
        comments: visitorsOf(s, user),
        signedIn: signedIn(user),
        team: !s.guest && signedIn(user) && mayOn(user, s.user_id).read, // they can also open it in the team
      };
    },
  },
  {
    method: 'POST',
    path: '/api/public/speeches/:key/comments',
    access: 'public',
    handle: ({ req, user, params, data }) => {
      const s = sharedSpeech(user, params.key);
      if (!s.guests) throw bad('Comments are turned off for this speech.');
      const who = signedIn(user) ? 'u' + user.id : 'ip' + ipOf(req),
        name = signedIn(user) ? user.name : FIELD.visitorName(data.name),
        text = FIELD.comment(data.text);
      if (get('SELECT count(*) n FROM visitor_comments WHERE speech_id = ?', s.id).n >= MAX_VISITOR_COMMENTS)
        throw bad('This speech has too many comments.');
      tries.limit('visit|' + who, COMMENTS_PER_WINDOW, 'Too many comments. Try again in 15 minutes.');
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
    path: '/api/visitor-comments/:comment',
    access: 'user',
    handle: ({ user, params }) => {
      const c = get('SELECT * FROM visitor_comments WHERE id = ?', idOf(params.comment));
      if (!c) throw missing();
      const s = get('SELECT user_id FROM speeches WHERE id = ?', c.speech_id),
        may = mayOn(user, s.user_id);
      if (c.user_id !== user.id && !may.details) throw may.read ? denied() : missing();
      run('DELETE FROM visitor_comments WHERE id = ?', c.id);
      return {};
    },
  },
];

module.exports = { shareInfo, visitorsOf, routes };
