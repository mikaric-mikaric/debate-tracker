'use strict';
// Speeches of people who are not signed in. The first upload puts a secret in a cookie of their browser. With it, that
// browser finds its speeches again: only there can they be read, corrected, shared and deleted. Once shared, anyone with
// the link reads and comments on them, on the same page as other shared speeches (sharing/speeches.js).
const { get, all, run, added } = require('../db');
const { words } = require('../db/words');
const { bad, missing } = require('../errors');
const { idOf, FIELD } = require('../checks');
const { cookieOf, setCookie, ipOf } = require('../accounts/sessions');
const tries = require('../accounts/tries');
const { visitorsOf } = require('../sharing/speeches');
const { newKey } = require('../sharing/visibility');
const { guestSpeechOf } = require('../teams/access');
const { secret, sha } = require('../util/secrets');
const { receive, checkUpload } = require('./upload');
const queue = require('./queue');

const WAITING = 3, // unfinished recordings of all guests together
  UPLOADS_PER_WINDOW = 10, // from one address in 15 minutes
  COOKIE = 'guest',
  COOKIE_SECONDS = 400 * 86400; // the longest that browsers keep one; each visit to the page starts it again

const LISTED = 'id, uploaded, guest_name, motion, status, error, seconds, words, share, share_key';
const view = (s, places = queue.places()) => ({
  ahead: s.status === 'queued' ? places.get(s.id) : undefined, // recordings to be transcribed before it
  id: s.id,
  uploaded: s.uploaded,
  name: s.guest_name,
  title: s.motion,
  status: s.status,
  error: s.error,
  seconds: s.seconds,
  words: s.words,
  key: s.share ? s.share_key : null, // the secret part of its link, while it is shared
  progress: queue.progressOf(s.id) ?? undefined, // from 0 to 1, while it is being turned into text
});
function secretOf(req) {
  const value = cookieOf(req, COOKIE);
  return value && sha(value);
}
const full = except => queue.guestsWaiting(except) >= WAITING;
const tooMany = () =>
  bad('Several speeches are already waiting to be transcribed. Try transcribing yours again later.');
const mine = (req, id) => guestSpeechOf(secretOf(req), id);
const remember = (req, res, value) => setCookie(req, res, value, COOKIE_SECONDS, COOKIE);

const routes = [
  // ready: transcription is on. full: so many guests are waiting that another recording is refused.
  {
    method: 'GET',
    path: '/api/guest/speeches',
    access: 'public',
    handle: ({ req, res }) => {
      const guest = secretOf(req),
        list = guest ? all(`SELECT ${LISTED} FROM speeches WHERE guest = ? ORDER BY id DESC`, guest) : [];
      if (list.length) remember(req, res, cookieOf(req, COOKIE));
      const places = queue.places();
      return { ready: queue.ready(), full: full(), speeches: list.map(s => view(s, places)) };
    },
  },
  {
    method: 'POST',
    path: '/api/guest/speeches',
    access: 'public',
    handle: ({ req, res, data }) => {
      checkUpload(data.language);
      const name = FIELD.visitorName.optional(data.name),
        title = FIELD.speechTitle.optional(data.title);
      if (full()) throw tooMany();
      tries.limit('guest-speech|' + ipOf(req), UPLOADS_PER_WINDOW, 'Too many uploads. Try again in 15 minutes.');
      const value = cookieOf(req, COOKIE) || secret(32);
      const id = added(
        run(
          "INSERT INTO speeches (guest, guest_name, uploaded, motion, language, status) VALUES (?, ?, ?, ?, ?, 'uploading')",
          sha(value),
          name,
          Date.now(),
          title,
          data.language,
        ),
      );
      queue.expect(id);
      remember(req, res, value);
      return { id };
    },
  },
  // The page says this during an upload. A web server in front of the app may pass on the recording only when it has all of
  // it, and until then the app would not know that it is coming. A place that was lost comes back only if there is room.
  {
    method: 'PUT',
    path: '/api/guest/speeches/:speech/sending',
    access: 'public',
    handle: ({ req, params }) => {
      const { id } = mine(req, params.speech),
        waits = queue.expected.get(id);
      if (waits && !(queue.lostPlace(id) && full(id))) waits.heard = Date.now();
      return {};
    },
  },
  {
    method: 'PUT',
    path: '/api/guest/speeches/:speech/audio',
    access: 'public',
    handle: async ({ req, params }) => {
      const s = mine(req, params.speech);
      // A recording that starts to arrive late has lost its place, and there may be no other
      if (s.status === 'uploading' && !queue.receiving.has(s.id) && full(s.id)) {
        run('DELETE FROM speeches WHERE id = ?', s.id);
        queue.stopSpeeches([s.id]);
        throw tooMany();
      }
      await receive(req, s);
      return {};
    },
    body: 'file',
  },
  {
    method: 'GET',
    path: '/api/guest/speeches/:speech',
    access: 'public',
    handle: ({ req, params }) => {
      const s = mine(req, params.speech);
      // The owner deletes any comment, so can is always true here
      return { ...view(s), transcript: s.transcript, comments: visitorsOf(s).map(c => ({ ...c, can: true })) };
    },
  },
  {
    method: 'PATCH',
    path: '/api/guest/speeches/:speech',
    access: 'public',
    handle: ({ req, params, data }) => {
      const s = mine(req, params.speech),
        text = FIELD.transcript(data.transcript);
      if (s.status !== 'done') throw bad('This speech has no transcript yet.');
      run('UPDATE speeches SET transcript = ?, words = ? WHERE id = ?', text, words(text), s.id);
      return {};
    },
    body: 'long',
  },
  // Shared with anyone who has the link, with comments. Sharing again after stopping makes a new link.
  {
    method: 'PUT',
    path: '/api/guest/speeches/:speech/share',
    access: 'public',
    handle: ({ req, params, data }) => {
      const s = mine(req, params.speech);
      if (s.status !== 'done') throw bad('This speech has no transcript yet.');
      const key = !data.on ? null : s.share ? s.share_key : newKey();
      run('UPDATE speeches SET share = ?, share_key = ?, guests = 1 WHERE id = ?', key ? 'public' : '', key, s.id);
      return { key };
    },
  },
  {
    method: 'DELETE',
    path: '/api/guest/speeches/:speech',
    access: 'public',
    handle: ({ req, params }) => {
      const s = mine(req, params.speech);
      run('DELETE FROM speeches WHERE id = ?', s.id);
      queue.stopSpeeches([s.id]);
      return {};
    },
  },
  {
    method: 'DELETE',
    path: '/api/guest/speeches/:speech/comments/:comment',
    access: 'public',
    handle: ({ req, params }) => {
      const s = mine(req, params.speech),
        c = get('SELECT id FROM visitor_comments WHERE id = ? AND speech_id = ?', idOf(params.comment), s.id);
      if (!c) throw missing();
      run('DELETE FROM visitor_comments WHERE id = ?', c.id);
      return {};
    },
  },
];

module.exports = { routes };
