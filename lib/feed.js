'use strict';
// The calendar subscription: a private address per person that Google Calendar (or Apple, Outlook) reads now and
// then. It lists what is still ahead: due dates not yet ticked off, and planned tournaments. Calendar apps fetch it
// on their own schedule, so changes show up there after a few hours.
const crypto = require('node:crypto');
const { all, get, run } = require('../db');
const { bad } = require('./common');
const Lang = require('../public/lang.js');

const BASE = (process.env.BASE_URL || '').replace(/\/+$/, '');
const HOST = BASE ? new URL(BASE).host : 'debate-tracker';

// Days as the calendar file writes them: 2026-12-24 → 20261224. All events are whole days, so time zones do not matter.
const ymd = d => d.replaceAll('-', '');
const nextDay = d => {
  const t = new Date(d + 'T12:00:00Z');
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
};
const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
// Text in a calendar file escapes \ ; , and line breaks. A lone carriage return counts as a line break too, because some
// calendar apps start a new line there, and the rest of a name could then pass for a line of the file.
const esc = s =>
  String(s)
    .replace(/[\\;,]/g, m => '\\' + m)
    .replace(/\r\n?|\n/g, '\\n');
// Lines longer than 75 bytes continue on the next line after a space. Cut between characters, never inside one.
function fold(line) {
  const out = [];
  let cur = '',
    bytes = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}
const oneLine = s => s.replace(/\s+/g, ' ').trim().slice(0, 200);
const firstName = n => n.trim().split(/\s+/)[0];

// What one person's calendar holds. Speakers: their teams' due dates they have not ticked off, and their own plans.
// Coaches: their teams' due dates that not every speaker has ticked off, and all their speakers' plans.
function events(u) {
  const t = (key, ...args) => Lang.text(u.lang || 'en', key, args),
    from = daysAgo(1), // a day back, so nothing goes missing in time zones behind the server's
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
  const teams = new Set(items.map(i => i.team)).size > 1 || coach,
    link = id => (BASE ? `${BASE}/#team-${id}` : '');
  const list = items.map(i => {
    const what = oneLine(i.kind === 'debate' ? i.motion || i.link : i.comment || i.link);
    return {
      uid: `item-${i.id}`,
      start: i.due,
      end: nextDay(i.due),
      summary:
        (i.kind === 'debate' ? t('Debate to watch: {0}', what) : t('Learning material: {0}', what)) +
        (teams ? ` (${i.team})` : ''),
      description: [i.link, i.kind === 'material' && i.comment ? i.comment : '', i.team].filter(Boolean).join('\n'),
      url: link(i.team_id),
    };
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
      uid: `plan-${p.id}`,
      start: p.start,
      end: nextDay(p.end || p.start),
      summary: p.name + (coach ? ` (${p.who.join(', ')}, ${p.team})` : ''),
      description: t('Planned tournament'),
      url: coach ? link(p.team_id) : '',
    });
  return list.sort((a, b) => a.start.localeCompare(b.start));
}

function ics(u) {
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Debate tracker//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Debate tracker',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];
  for (const e of events(u))
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@${HOST}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(e.start)}`,
      `DTEND;VALUE=DATE:${ymd(e.end)}`,
      `SUMMARY:${esc(e.summary)}`,
      ...(e.description ? [`DESCRIPTION:${esc(e.description)}`] : []),
      ...(e.url ? [`URL:${e.url}`] : []),
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

// GET /cal/<secret>.ics, which calendar apps fetch without a session
function serve(req, res, url) {
  const token = /^\/cal\/([\w-]{43})\.ics$/.exec(url)?.[1],
    u = token && get("SELECT * FROM users WHERE feed = ? AND role IN ('speaker', 'coach')", token);
  if (!u) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('This calendar link was turned off or does not exist.\n');
  }
  res.writeHead(200, {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Cache-Control': 'private, max-age=300',
    'X-Robots-Tag': 'noindex',
  });
  res.end(req.method === 'HEAD' ? '' : ics(u));
}

const routes = [
  {
    method: 'POST',
    path: /^\/api\/me\/calendar$/,
    access: 'user',
    handle: ({ user }) => {
      if (!['speaker', 'coach'].includes(user.role)) throw bad('Only speakers and coaches have a calendar to add.');
      // A new address each time, so turning it off and on again also stops anyone who had the old one
      const feed = crypto.randomBytes(32).toString('base64url');
      run('UPDATE users SET feed = ? WHERE id = ?', feed, user.id);
      return { calendar: feed };
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/me\/calendar$/,
    access: 'user',
    handle: ({ user }) => {
      run('UPDATE users SET feed = NULL WHERE id = ?', user.id);
      return {};
    },
  },
];

module.exports = { routes, serve, events, ics, fold, esc };
