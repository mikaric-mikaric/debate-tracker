'use strict';
// Adding a speech takes two steps: first its details, which give it a number, and then the recording itself. A speech can
// also be logged without a recording, and get one later.
const { run, added } = require('../db');
const { Fail, bad, denied, missing } = require('../errors');
const { idOf, FIELD } = require('../checks');
const { saveFile } = require('../http/body');
const { LANGUAGES, MAX_UPLOAD_MB } = require('../../public/rules.js');
const { mayOn, isSpeaker, teamFor, manages, speechOf } = require('../teams/access');
const { COLUMNS, speechDetails } = require('./details');
const { markSeen } = require('./marks');
const queue = require('./queue');

const MAX_UPLOAD = MAX_UPLOAD_MB * 1024 * 1024,
  WAITING = 5; // unfinished recordings of one speaker
// Recordings now arriving for speeches saved without one, and whose they are. The database does not show them yet.
const adding = new Map();
const tooLarge = () => new Fail(413, 'This file is larger than 200 MB. Use an audio file instead of a video.');

// The recording of a speech whose details are saved. If it does not arrive, the speech is deleted again.
async function receive(req, s) {
  if (s.status !== 'uploading' || queue.receiving.has(s.id)) throw bad('This speech already has a recording.');
  queue.receiving.set(s.id, req);
  queue.expected.delete(s.id);
  try {
    await saveFile(req, queue.audioOf(s.id), MAX_UPLOAD, tooLarge);
    if (!run("UPDATE speeches SET status = 'queued' WHERE id = ?", s.id).changes) throw missing(); // deleted meanwhile
  } catch (e) {
    queue.dropAudio(s.id);
    run('DELETE FROM speeches WHERE id = ?', s.id);
    throw e;
  } finally {
    queue.receiving.delete(s.id);
  }
  queue.next();
}
// A speech that has no transcript and is not getting one: it was logged without a recording, or transcribing it failed
const hasNoText = s => ['done', 'failed'].includes(s.status) && !s.transcript && s.seconds === null;
// A recording for such a speech. If it does not arrive, the speech stays as it was.
async function addRecording(req, s, language) {
  if (!hasNoText(s) || queue.receiving.has(s.id)) throw bad('This speech already has a recording.');
  checkUpload(language);
  checkWaiting(s.user_id);
  queue.receiving.set(s.id, req);
  adding.set(s.id, s.user_id);
  try {
    await saveFile(req, queue.audioOf(s.id), MAX_UPLOAD, tooLarge);
    const saved = run("UPDATE speeches SET status = 'queued', language = ?, error = '' WHERE id = ?", language, s.id);
    if (!saved.changes) throw missing(); // deleted meanwhile
  } catch (e) {
    queue.dropAudio(s.id);
    throw e;
  } finally {
    adding.delete(s.id);
    queue.receiving.delete(s.id);
  }
  queue.next();
}
function checkWaiting(userId) {
  const arriving = [...adding.values()].filter(who => who === userId).length;
  if (queue.unfinished(userId).length + arriving >= WAITING)
    throw bad(`There are already ${WAITING} recordings waiting. Try again when one is finished.`);
}
// Whether a recording can be uploaded now, in this language ('' to let the model find out)
function checkUpload(language) {
  if (!queue.ready()) throw bad('Transcription is not set up on this server.');
  if (language !== '' && !LANGUAGES.includes(language)) throw bad('Choose a language.');
  queue.dropStale();
}

const routes = [
  {
    method: 'POST',
    path: '/api/teams/:team/speeches',
    access: 'user',
    handle: ({ user, params, data }) => {
      const t = teamFor(user, params.team),
        who = data.user ? idOf(data.user) : user.id; // coaches and admins upload for a speaker
      if (!isSpeaker(t.id, who) || !(who === user.id || manages(user, t))) throw denied();
      const logged = data.recording === false; // without a recording
      if (!logged) {
        checkUpload(data.language);
        checkWaiting(who);
      }
      const d = speechDetails(data),
        may = mayOn(user, who);
      const notes = [
        may.self ? FIELD.selfNote.optional(data.self) : '',
        may.coach ? FIELD.coachNote.optional(data.coach) : '',
      ];
      const said = name => d[COLUMNS.indexOf(name)];
      if (logged && ![said('motion'), said('tournament'), said('round'), ...notes].some(Boolean))
        throw bad('Fill in the motion, tournament, round, notes or feedback, or choose a recording.');
      const id = added(
        run(
          `INSERT INTO speeches (user_id, uploaded, ${COLUMNS}, self_note, coach_note, language, status)
          VALUES (?, ?, ${COLUMNS.map(() => '?')}, ?, ?, ?, ?)`,
          who,
          Date.now(),
          ...d,
          ...notes,
          logged ? '' : data.language,
          logged ? 'done' : 'uploading',
        ),
      );
      if (!logged) queue.expect(id);
      if (who !== user.id) {
        markSeen(user.id, id); // the uploader does not get a "new" mark for their own upload
        if (notes[1]) run('UPDATE speeches SET coach_changed = ? WHERE id = ?', Date.now(), id);
      }
      return { id };
    },
  },
  {
    method: 'PUT',
    path: '/api/speeches/:speech/audio',
    access: 'user',
    handle: async ({ req, user, params, query }) => {
      const s = speechOf(user, params.speech, 'details');
      if (s.status === 'uploading') await receive(req, s);
      else await addRecording(req, s, query.get('language') || '');
      return {};
    },
    body: 'file',
  },
];

module.exports = { receive, checkUpload, routes };
