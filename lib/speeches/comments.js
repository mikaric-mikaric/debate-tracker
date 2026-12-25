'use strict';
// Comments of the team on a speech: on one paragraph, or on the whole speech. Everyone who reads the speech writes, and
// people change their own. A comment keeps the start of its paragraph, so it is found again after the text is corrected.
const { get, all, run } = require('../db');
const { bad, denied, missing } = require('../errors');
const { idOf, FIELD } = require('../checks');
const { speechOf } = require('../teams/access');

const MAX_COMMENTS = 500; // on one speech

const commentsOf = speechId =>
  all(
    `SELECT c.id, c.user_id user, u.name, c.paragraph, c.quote, c.text, c.created
    FROM comments c JOIN users u ON u.id = c.user_id WHERE c.speech_id = ? ORDER BY c.id`,
    speechId,
  );
// What coaches (and admins, who can do the same) wrote on all speeches of one speaker. Teammates' comments are left out.
const coachCommentsOf = speakerId =>
  all(
    `SELECT c.speech_id speech, c.quote, c.text FROM comments c JOIN speeches s ON s.id = c.speech_id
    JOIN users u ON u.id = c.user_id
    WHERE s.user_id = ? AND c.user_id <> s.user_id AND u.role IN ('coach', 'admin')
    ORDER BY c.paragraph IS NULL, c.paragraph, c.id`,
    speakerId,
  );
function ownComment(user, id) {
  const c = get('SELECT * FROM comments WHERE id = ?', idOf(id));
  if (!c) throw missing();
  speechOf(user, c.speech_id);
  if (c.user_id !== user.id && user.role !== 'admin') throw denied();
  return c;
}

const routes = [
  {
    method: 'POST',
    path: '/api/speeches/:speech/comments',
    access: 'user',
    handle: ({ user, params, data }) => {
      const s = speechOf(user, params.speech),
        n = data.paragraph ?? null;
      if (s.status !== 'done') throw bad('This speech has no transcript yet.');
      const quote = n === null ? '' : Number.isSafeInteger(n) && s.transcript.split(/\n{2,}/)[n]; // the page splits it the same way
      if (quote === undefined || quote === false) throw bad('That paragraph is not there any more. Reload the page.');
      if (get('SELECT count(*) n FROM comments WHERE speech_id = ?', s.id).n >= MAX_COMMENTS)
        throw bad('This speech has too many comments.');
      run(
        'INSERT INTO comments (speech_id, user_id, paragraph, quote, text, created, changed) VALUES (?, ?, ?, ?, ?, ?, ?)',
        s.id,
        user.id,
        n,
        quote.slice(0, 300),
        FIELD.comment(data.text),
        Date.now(),
        Date.now(),
      );
      return {};
    },
  },
  {
    method: 'PATCH',
    path: '/api/comments/:comment',
    access: 'user',
    handle: ({ user, params, data }) => {
      run(
        'UPDATE comments SET text = ?, changed = ? WHERE id = ?',
        FIELD.comment(data.text),
        Date.now(),
        ownComment(user, params.comment).id,
      );
      return {};
    },
  },
  {
    method: 'DELETE',
    path: '/api/comments/:comment',
    access: 'user',
    handle: ({ user, params }) => {
      run('DELETE FROM comments WHERE id = ?', ownComment(user, params.comment).id);
      return {};
    },
  },
];

module.exports = { coachCommentsOf, commentsOf, routes };
