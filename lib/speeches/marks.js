'use strict';
// "New" marks. For the team's coach, a pupil's speech is new until they open it. For the speaker, their own speech is new
// while it has feedback (the coach's notes, or a comment by anyone else) that they have not seen. Only finished speeches
// are marked, and nothing from before the account existed or from before marks were added.
const { all, run, idList } = require('../db');

// When feedback that the speaker did not write last changed; 0 if there is none
const FEEDBACK = `max(s.coach_changed,
  coalesce((SELECT max(c.changed) FROM comments c WHERE c.speech_id = s.id AND c.user_id <> s.user_id), 0),
  coalesce((SELECT max(v.created) FROM visitor_comments v WHERE v.speech_id = s.id AND v.user_id IS NOT s.user_id), 0))`;
// Speeches that are new to the reader. Placeholders: the reader's id, their id again, their marks_since twice, their id.
const QUERY = `speeches s
  LEFT JOIN speech_seen n ON n.speech_id = s.id AND n.user_id = ?
  WHERE s.status = 'done' AND CASE WHEN s.user_id = ? THEN ${FEEDBACK} > max(coalesce(n.at, 0), ?)
    ELSE s.uploaded > ? AND n.at IS NULL AND EXISTS
      (SELECT 1 FROM teams t JOIN team_speakers p ON p.team_id = t.id WHERE t.coach_id = ? AND p.user_id = s.user_id)
    END`;
const values = user => [user.id, user.id, user.marks_since, user.marks_since, user.id];

// The new speeches among those of these speakers, as a set of ids. ids: a JSON list, as idList() makes it.
const freshOf = (user, ids) =>
  new Set(
    all(`SELECT s.id FROM ${QUERY} AND s.user_id IN (SELECT value FROM json_each(?))`, ...values(user), ids).map(
      r => r.id,
    ),
  );
// The teams with the number of new speeches in each, as "fresh"
function withFresh(user, teams) {
  const counts = new Map(
    all(
      `SELECT q.team_id id, count(*) n FROM team_speakers q JOIN (SELECT s.id, s.user_id FROM ${QUERY}) f ON f.user_id = q.user_id
      WHERE q.team_id IN (SELECT value FROM json_each(?)) GROUP BY q.team_id`,
      ...values(user),
      idList(teams.map(t => t.id)),
    ).map(r => [r.id, r.n]),
  );
  return teams.map(t => ({ ...t, fresh: counts.get(t.id) || 0 }));
}
const markSeen = (userId, speechId) =>
  run(
    'INSERT INTO speech_seen (user_id, speech_id, at) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET at = excluded.at',
    userId,
    speechId,
    Date.now(),
  );

module.exports = { freshOf, withFresh, markSeen };
