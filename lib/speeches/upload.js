'use strict';
// Adding a speech takes two steps: first its details, which give it a number, and then the recording itself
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
      checkUpload(data.language);
      if (queue.unfinished(who).length >= WAITING)
        throw bad(`There are already ${WAITING} recordings waiting. Try again when one is finished.`);
      const d = speechDetails(data),
        may = mayOn(user, who);
      const notes = [
        may.self ? FIELD.selfNote.optional(data.self) : '',
        may.coach ? FIELD.coachNote.optional(data.coach) : '',
      ];
      const id = added(
        run(
          `INSERT INTO speeches (user_id, uploaded, ${COLUMNS}, self_note, coach_note, language, status)
          VALUES (?, ?, ${COLUMNS.map(() => '?')}, ?, ?, ?, 'uploading')`,
          who,
          Date.now(),
          ...d,
          ...notes,
          data.language,
        ),
      );
      queue.expect(id);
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
    handle: async ({ req, user, params }) => {
      const s = speechOf(user, params.speech, 'details');
      await receive(req, s);
      return {};
    },
    body: 'file',
  },
];

module.exports = { receive, checkUpload, routes };
