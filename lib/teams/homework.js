'use strict';
// Speech homework: give a speech on a motion, by a date if there is one. The coach picks which pupils get it. A pupil has
// done it when they upload or log a speech with the same motion after it was set; it can also be ticked and cleared by hand.
const { get, all, run, added, tx, idList } = require('../db');
const { bad, missing } = require('../errors');
const { anyDate, date, idOf, FIELD } = require('../checks');
const { keyOf } = require('../motions/key');
const { isSpeaker, managed, managedRow, row, pupilFor } = require('./access');

// One row for each homework and each pupil it is for, who is still in the team, with the pupil (u) and the team (t).
// where: a fixed condition on h, p, u and t.
// spoken: when they first gave a speech on the motion after it was set, in milliseconds, or null. hand: 1 ticked by hand,
// 0 cleared by hand, null neither.
function assignments(where, ...values) {
  const rows = all(
    `SELECT h.id, h.team_id, h.motion, h.comment, h.due, h.created, p.user_id user, p.done hand, p.date,
    t.name team, u.name, u.username email, u.lang
    FROM homework h JOIN homework_pupils p ON p.homework_id = h.id JOIN teams t ON t.id = h.team_id
    JOIN users u ON u.id = p.user_id
    JOIN team_speakers s ON s.team_id = h.team_id AND s.user_id = p.user_id WHERE ${where} ORDER BY h.id DESC, s.slot`,
    ...values,
  );
  if (!rows.length) return rows;
  const spoken = new Map(); // by pupil and motion, earliest first
  for (const s of all(
    `SELECT user_id, motion, uploaded FROM speeches WHERE user_id IN (SELECT value FROM json_each(?))
    AND uploaded >= ? AND motion <> '' AND status <> 'uploading' ORDER BY uploaded`,
    idList([...new Set(rows.map(r => r.user))]),
    Math.min(...rows.map(r => r.created)),
  )) {
    const key = s.user_id + ' ' + keyOf(s.motion);
    spoken.set(key, [...(spoken.get(key) || []), s.uploaded]);
  }
  return rows.map(r => ({
    ...r,
    spoken: spoken.get(r.user + ' ' + keyOf(r.motion))?.find(at => at >= r.created) ?? null,
  }));
}
const isDone = r => (r.hand === null ? r.spoken !== null : r.hand === 1);

// For the team page. shown: the pupils whose work the reader sees; manage: the reader also sees homework for nobody.
function homeworkOf(teamId, shown, manage) {
  const list = new Map(
    all('SELECT id, motion, comment, due FROM homework WHERE team_id = ? ORDER BY id DESC', teamId).map(h => [
      h.id,
      { ...h, pupils: [], done: {}, spoken: {} },
    ]),
  );
  for (const r of assignments('h.team_id = ?', teamId)) {
    if (!shown.has(r.user)) continue;
    const h = list.get(r.id);
    h.pupils.push(r.user);
    // done: ticked by hand, with the day. spoken: done by a speech, with the moment, which the page turns into a day.
    if (r.hand === 1) h.done[r.user] = r.date;
    else if (r.hand === null && r.spoken !== null) h.spoken[r.user] = r.spoken;
  }
  return [...list.values()].filter(h => manage || h.pupils.length);
}

function fields(t, b) {
  if (!Array.isArray(b.pupils) || !b.pupils.length || b.pupils.length > 30) throw bad('Choose at least one pupil.');
  const pupils = [...new Set(b.pupils.map(idOf))];
  if (!pupils.every(p => isSpeaker(t.id, p))) throw bad('Choose at least one pupil.');
  return { values: [FIELD.motion(b.motion), FIELD.comment.optional(b.comment), b.due ? anyDate(b.due) : ''], pupils };
}
const assign = (id, pupils) =>
  pupils.forEach(p => run('INSERT OR IGNORE INTO homework_pupils (homework_id, user_id) VALUES (?, ?)', id, p));

const routes = [
  {
    method: 'POST',
    path: '/api/teams/:team/homework',
    access: 'user',
    handle: ({ user, params, data }) => {
      const t = managed(user, params.team),
        { values, pupils } = fields(t, data);
      tx(() => {
        const id = added(
          run(
            'INSERT INTO homework (team_id, motion, comment, due, created) VALUES (?, ?, ?, ?, ?)',
            t.id,
            ...values,
            Date.now(),
          ),
        );
        assign(id, pupils);
      });
      return {};
    },
  },
  {
    method: 'PATCH',
    path: '/api/homework/:homework',
    access: 'user',
    handle: ({ user, params, data }) => {
      const [h, t] = managedRow('homework', user, params.homework),
        { values, pupils } = fields(t, data);
      tx(() => {
        run('UPDATE homework SET motion = ?, comment = ?, due = ? WHERE id = ?', ...values, h.id);
        // Pupils who stay keep their ticks
        run(
          'DELETE FROM homework_pupils WHERE homework_id = ? AND user_id NOT IN (SELECT value FROM json_each(?))',
          h.id,
          idList(pupils),
        );
        assign(h.id, pupils);
      });
      return {};
    },
  },
  {
    method: 'DELETE',
    path: '/api/homework/:homework',
    access: 'user',
    handle: ({ user, params }) => {
      const [h] = managedRow('homework', user, params.homework);
      run('DELETE FROM homework WHERE id = ?', h.id);
      return {};
    },
  },
  // Pupils for themselves; the coach and admins for anyone it is for
  {
    method: 'PUT',
    path: '/api/homework/:homework/done/:user',
    access: 'user',
    handle: ({ user, params, data }) => {
      const [h, t] = row('homework', user, params.homework),
        who = pupilFor(user, t, params.user);
      if (!get('SELECT 1 x FROM homework_pupils WHERE homework_id = ? AND user_id = ?', h.id, who)) throw missing();
      let hand = 1,
        day = '';
      if (data.date === null) {
        // With a speech that would tick it, it stays cleared; without one, a later speech still ticks it
        hand = assignments('h.id = ? AND p.user_id = ?', h.id, who)[0].spoken === null ? null : 0;
      } else day = date(data.date);
      run('UPDATE homework_pupils SET done = ?, date = ? WHERE homework_id = ? AND user_id = ?', hand, day, h.id, who);
      return {};
    },
  },
];

module.exports = { routes, assignments, homeworkOf, isDone };
