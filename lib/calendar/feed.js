'use strict';
// The calendar subscription: a private address per person that Google Calendar (or Apple, Outlook) reads now and
// then. It lists what is still ahead: due dates not yet ticked off, and planned tournaments. Calendar apps fetch it
// on their own schedule, so changes show up there after a few hours.
const { BASE_URL } = require('../config');
const { all, get, run } = require('../db');
const { bad } = require('../errors');
const Lang = require('../../public/lang.js');
const { sendText } = require('../http/reply');
const { addDays, serverDay } = require('../util/days');
const { secret } = require('../util/secrets');
const { titleOf, oneLine, firstName } = require('../util/titles');
const { assignments, isDone } = require('../teams/homework');
const { ics } = require('./ics');

const HOST = BASE_URL ? new URL(BASE_URL).host : 'debate-tracker'; // makes the events' ids different from other sites'

// What one person's calendar holds. Speakers: their teams' due dates they have not ticked off, and their own plans.
// Coaches: their teams' due dates that not every speaker has ticked off, and all their speakers' plans.
function events(u) {
  const t = (key, ...args) => Lang.text(u.lang || 'en', key, args),
    from = serverDay(-1), // a day back, so nothing goes missing in time zones behind the server's
    coach = u.role === 'coach';
  const items = all(
    coach
      ? `SELECT i.*, t.name team FROM items i JOIN teams t ON t.id = i.team_id
         WHERE t.coach_id = ? AND i.due >= ?
           AND (SELECT COUNT(*) FROM completions c JOIN team_speakers s ON s.user_id = c.user_id AND s.team_id = i.team_id
                WHERE c.item_id = i.id) < (SELECT COUNT(*) FROM team_speakers s WHERE s.team_id = i.team_id)
         ORDER BY i.due, i.id`
      : `SELECT i.*, t.name team FROM items i JOIN teams t ON t.id = i.team_id
         JOIN team_speakers s ON s.team_id = t.id AND s.user_id = ?
         WHERE i.due >= ? AND NOT EXISTS (SELECT 1 FROM completions c WHERE c.item_id = i.id AND c.user_id = s.user_id)
         ORDER BY i.due, i.id`,
    u.id,
    from,
  );
  const plans = all(
    coach
      ? `SELECT p.*, u.name who, t.id team_id, t.name team FROM plans p JOIN team_speakers s ON s.user_id = p.user_id
         JOIN teams t ON t.id = s.team_id JOIN users u ON u.id = p.user_id
         WHERE t.coach_id = ? AND max(p.start, p.end) >= ? ORDER BY p.start, p.id`
      : `SELECT p.* FROM plans p WHERE p.user_id = ? AND max(p.start, p.end) >= ? ORDER BY p.start, p.id`,
    u.id,
    from,
  );
  const homework = homeworkAhead(u, coach, from),
    teams = new Set([...items, ...homework].map(i => i.team)).size > 1 || coach,
    link = id => (BASE_URL ? `${BASE_URL}/#team-${id}` : '');
  const list = items.map(i => {
    const what = oneLine(titleOf(i));
    return {
      uid: `item-${i.id}@${HOST}`,
      start: i.due,
      end: addDays(i.due, 1),
      summary:
        (i.kind === 'debate' ? t('Debate to watch: {0}', what) : t('Learning material: {0}', what)) +
        (teams ? ` (${i.team})` : ''),
      description: [i.link, i.kind === 'material' && i.comment ? i.comment : '', i.team].filter(Boolean).join('\n'),
      url: link(i.team_id),
    };
  });
  for (const h of homework)
    list.push({
      uid: `homework-${h.id}@${HOST}`,
      start: h.due,
      end: addDays(h.due, 1),
      summary: t('Speech homework: {0}', oneLine(h.motion)) + (teams ? ` (${h.team})` : ''),
      description: [h.comment, h.team].filter(Boolean).join('\n'),
      url: link(h.team_id),
    });
  // A coach sees a tournament that several speakers of a team planned once, with all their names
  const seen = new Map();
  for (const p of plans) {
    const key = coach ? [p.team_id, p.name, p.start, p.end].join('|') : String(p.id);
    if (seen.has(key)) {
      seen.get(key).who.push(firstName(p.who));
      continue;
    }
    seen.set(key, { ...p, who: coach ? [firstName(p.who)] : [] });
  }
  for (const p of seen.values())
    list.push({
      uid: `plan-${p.id}@${HOST}`,
      start: p.start,
      end: addDays(p.end || p.start, 1),
      summary: p.name + (coach ? ` (${p.who.join(', ')}, ${p.team})` : ''),
      description: t('Planned tournament'),
      url: coach ? link(p.team_id) : '',
    });
  return list.sort((a, b) => a.start.localeCompare(b.start));
}

// Speech homework that is still to do: a speaker's own; for a coach, what not every pupil has done
function homeworkAhead(u, coach, from) {
  const rows = coach
    ? assignments(`h.due >= ? AND h.team_id IN (SELECT id FROM teams WHERE coach_id = ?)`, from, u.id)
    : assignments('h.due >= ? AND p.user_id = ?', from, u.id);
  const open = new Map();
  for (const r of rows.filter(r => !isDone(r)))
    open.set(r.id, { ...r, team: get('SELECT name FROM teams WHERE id = ?', r.team_id).name });
  return [...open.values()];
}

const routes = [
  // Calendar apps fetch this without a session. The secret in the address says whose calendar it is.
  {
    method: 'GET',
    path: '/cal/:key.ics',
    access: 'public',
    handle: ({ res, params }) => {
      const u = get("SELECT * FROM users WHERE feed = ? AND role IN ('speaker', 'coach')", params.key);
      if (!u) return sendText(res, 404, 'This calendar link was turned off or does not exist.\n');
      res.writeHead(200, {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Cache-Control': 'private, max-age=300',
        'X-Robots-Tag': 'noindex',
      });
      res.end(ics(events(u)));
    },
  },
  {
    method: 'POST',
    path: '/api/me/calendar',
    access: 'user',
    handle: ({ user }) => {
      if (!['speaker', 'coach'].includes(user.role)) throw bad('Only speakers and coaches have a calendar to add.');
      // A new address each time, so turning it off and on again also stops anyone who had the old one
      const feed = secret();
      run('UPDATE users SET feed = ? WHERE id = ?', feed, user.id);
      return { calendar: feed };
    },
  },
  {
    method: 'DELETE',
    path: '/api/me/calendar',
    access: 'user',
    handle: ({ user }) => {
      run('UPDATE users SET feed = NULL WHERE id = ?', user.id);
      return {};
    },
  },
];

module.exports = { events, routes };
