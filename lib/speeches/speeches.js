'use strict';
// Speeches: the list of a team, one speech with its transcript and notes, changing and deleting
const { get, all, run, tx, idList } = require('../db');
const { words } = require('../db/words');
const { bad, denied } = require('../errors');
const { FIELD } = require('../checks');
const { shareInfo, visitorsOf } = require('../sharing/speeches');
const { mayOn, pupilFor, teamFor, speechOf } = require('../teams/access');
const { people } = require('../teams/members');
const { coachCommentsOf, commentsOf } = require('./comments');
const { freshOf, markSeen } = require('./marks');
const { COLUMNS, pointsOf, speechDetails } = require('./details');
const queue = require('./queue');

// Everything a list shows, without the transcripts and notes, which can be long
const LISTED =
  'id, user_id, uploaded, tournament, tournament_date, round, position, result, points, motion, language, status, error, seconds, words';
// One speech in a list. may and notes are worked out beforehand, so a long list does not ask the database again for each speech.
const NO_NOTES = { comments: 0, rev: '0:0' };
const speechView = (s, may, notes = NO_NOTES, fresh = false, places = queue.places()) => ({
  ahead: s.status === 'queued' ? places.get(s.id) : undefined, // recordings to be transcribed before it
  fresh,
  id: s.id,
  user: s.user_id,
  uploaded: s.uploaded,
  tournament: s.tournament,
  tdate: s.tournament_date,
  round: s.round,
  position: s.position,
  result: s.result,
  points: pointsOf(s),
  motion: s.motion,
  language: s.language,
  status: s.status,
  error: s.error,
  seconds: s.seconds,
  words: s.words,
  may,
  ...notes,
  progress: queue.progressOf(s.id) ?? undefined, // from 0 to 1, while it is being turned into text
});
const notesOf = id =>
  get(
    "SELECT count(*) comments, count(*) || ':' || coalesce(max(changed), 0) rev FROM comments WHERE speech_id = ?",
    id,
  );

const routes = [
  {
    method: 'GET',
    path: '/api/teams/:team/speeches',
    access: 'user',
    handle: ({ user, params }) => {
      const t = teamFor(user, params.team),
        ids = idList(people(user, t).speakers.map(x => x.id)); // a group's student: only their own
      // Everything the team's speakers have spoken, also in earlier teams
      const list = all(
        `SELECT ${LISTED} FROM speeches WHERE user_id IN (SELECT value FROM json_each(?)) ORDER BY id DESC`,
        ids,
      );
      const notes = new Map(
        all(
          `SELECT c.speech_id id, count(*) comments, count(*) || ':' || max(c.changed) rev FROM comments c JOIN speeches s ON s.id = c.speech_id
      WHERE s.user_id IN (SELECT value FROM json_each(?)) GROUP BY c.speech_id`,
          ids,
        ).map(r => [r.id, { comments: r.comments, rev: r.rev }]),
      );
      const fresh = freshOf(user, ids),
        may = new Map(); // the same few speakers own every speech here
      for (const s of list) if (!may.has(s.user_id)) may.set(s.user_id, mayOn(user, s.user_id));
      const places = queue.places(); // once for the whole list
      return {
        ready: queue.ready(),
        speeches: list.map(s => speechView(s, may.get(s.user_id), notes.get(s.id), fresh.has(s.id), places)),
      };
    },
  },
  // Everything that one speaker has spoken, with the transcripts and what coaches say about them, for a download. Speakers
  // get only their own; the team's coach and admins get each pupil's.
  {
    method: 'GET',
    path: '/api/teams/:team/speeches/texts/:user',
    access: 'user',
    handle: ({ user, params }) => {
      const id = pupilFor(user, teamFor(user, params.team), params.user),
        comments = Map.groupBy(coachCommentsOf(id), c => c.speech);
      return {
        speeches: all(
          `SELECT id, user_id user, uploaded, tournament, tournament_date tdate, round, position, result, points, motion,
          transcript, coach_note coach FROM speeches WHERE user_id = ? ORDER BY id DESC`,
          id,
        ).map(s => ({
          ...s,
          points: pointsOf(s),
          comments: (comments.get(s.id) || []).map(({ quote, text }) => ({ quote, text })),
        })),
      };
    },
  },
  {
    method: 'GET',
    path: '/api/speeches/:speech',
    access: 'user',
    handle: ({ user, params }) => {
      const s = speechOf(user, params.speech);
      return {
        ...speechView(s, mayOn(user, s.user_id), notesOf(s.id)),
        transcript: s.transcript,
        self: s.self_note,
        coach: s.coach_note,
        notes: commentsOf(s.id),
        ...shareInfo(s), // shared outside the team, and how
        visitors: visitorsOf(s, user), // comments from outside the team
      };
    },
  },
  {
    method: 'PATCH',
    path: '/api/speeches/:speech',
    access: 'user',
    handle: ({ user, params, data }) => {
      // Each part is changed only if it was sent, and only by those who may
      const s = speechOf(user, params.speech),
        may = mayOn(user, s.user_id),
        need = k => {
          if (!may[k]) throw denied();
        };
      const d = data.details && (need('details'), speechDetails(data.details));
      if (data.self !== undefined) need('self');
      if (data.coach !== undefined) need('coach');
      if (data.transcript !== undefined) {
        need('owner');
        if (s.status !== 'done') throw bad('This speech has no transcript yet.');
      }
      tx(() => {
        if (d) run(`UPDATE speeches SET ${COLUMNS.map(c => c + ' = ?')} WHERE id = ?`, ...d, s.id);
        if (data.self !== undefined)
          run('UPDATE speeches SET self_note = ? WHERE id = ?', FIELD.selfNote.optional(data.self), s.id);
        if (data.coach !== undefined) {
          const note = FIELD.coachNote.optional(data.coach);
          // When it changes, it is new feedback for the speaker (an empty one is not)
          if (note !== s.coach_note)
            run(
              'UPDATE speeches SET coach_note = ?, coach_changed = ? WHERE id = ?',
              note,
              note ? Date.now() : 0,
              s.id,
            );
        }
        if (data.transcript !== undefined) {
          const v = FIELD.transcript(data.transcript);
          run('UPDATE speeches SET transcript = ?, words = ? WHERE id = ?', v, words(v), s.id);
        }
      });
      return {};
    },
    body: 'long',
  },
  // The reader opened the speech, so it is not new to them any more
  {
    method: 'PUT',
    path: '/api/speeches/:speech/seen',
    access: 'user',
    handle: ({ user, params }) => {
      markSeen(user.id, speechOf(user, params.speech).id);
      return {};
    },
  },
  {
    method: 'DELETE',
    path: '/api/speeches/:speech',
    access: 'user',
    handle: ({ user, params }) => {
      const s = speechOf(user, params.speech, 'owner'); // the speaker or an admin
      run('DELETE FROM speeches WHERE id = ?', s.id);
      queue.stopSpeeches([s.id]);
      return {};
    },
  },
];

module.exports = { routes };
