'use strict';
// Emails speakers the day before something is due. Each person gets one email that lists everything, and each item
// is mentioned once per due date. server.js checks every hour; hosts that stop idle apps can run "node remind.js" daily.
const { EMAIL, all, run, log } = require('./db');
const mail = require('./mail');
const Lang = require('./public/lang.js');

const day = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};
const oneLine = s => s.replace(/\s+/g, ' ').slice(0, 200);

async function remind() {
  // gives { sent, failed }
  if (!mail.on) return { sent: 0, failed: 0 };
  const today = day(),
    tomorrow = day(1);
  // Only to confirmed addresses, so nobody gets email because someone else typed their address
  const rows = all(
    `SELECT i.id, i.due, i.kind, i.link, i.motion, i.comment, t.name team, u.id user, u.name, u.username email, u.lang
    FROM items i JOIN teams t ON t.id = i.team_id JOIN team_speakers s ON s.team_id = t.id JOIN users u ON u.id = s.user_id
    WHERE i.due BETWEEN ? AND ? AND u.verified = 1 AND u.reminders = 1
      AND NOT EXISTS (SELECT 1 FROM completions c WHERE c.item_id = i.id AND c.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM reminders r WHERE r.item_id = i.id AND r.user_id = u.id AND r.due = i.due)
    ORDER BY i.due, i.id`,
    today,
    tomorrow,
  );
  const people = new Map();
  for (const r of rows) {
    if (!people.has(r.user)) people.set(r.user, []);
    people.get(r.user).push(r);
  }
  let sent = 0,
    failed = 0,
    left = people.size;
  for (const list of people.values()) {
    left--;
    // Claimed before sending, so two checks at the same time cannot send the same reminder twice
    const mine = list.filter(
      r => run('INSERT OR IGNORE INTO reminders (item_id, user_id, due) VALUES (?, ?, ?)', r.id, r.user, r.due).changes,
    );
    if (!mine.length || !EMAIL.test(mine[0].email)) continue;
    const { name, email, lang } = mine[0],
      t = (key, ...args) => Lang.text(lang || 'en', key, args);
    const what = r =>
      `- ${oneLine(r.kind === 'debate' ? r.motion : r.comment || r.link)}\n  ${t(r.due === today ? 'Due today' : 'Due tomorrow')}, ${r.team}\n  ${r.link}`;
    try {
      await mail.send(
        email,
        mine.length === 1
          ? t(mine[0].due === today ? 'Due today on Debate tracker' : 'Due tomorrow on Debate tracker')
          : t('{0} things due soon on Debate tracker', mine.length),
        t(
          'Hi {0},\n\nStill to do:\n\n{1}\n\nTick them off when you are done: {2}\n\nTo stop these emails, open the site and choose Email reminders.\n',
          name,
          mine.map(what).join('\n\n'),
          mail.base,
        ),
        true,
      );
      sent++;
    } catch (e) {
      for (const r of mine)
        run('DELETE FROM reminders WHERE item_id = ? AND user_id = ? AND due = ?', r.id, r.user, r.due);
      failed++;
      log('A reminder was not sent:', e.message);
      if (e.full) {
        failed += left;
        log(`People still waiting for a reminder: ${left + 1}. They get it at a later check, if it is still due.`);
        break;
      }
    }
  }
  return { sent, failed };
}
let busy = false;
async function check() {
  // by day only, in the server's time zone
  const h = new Date().getHours();
  if (busy || h < 7 || h > 20) return;
  busy = true;
  try {
    await remind();
  } catch (e) {
    log('Reminders:', e.message);
  } finally {
    busy = false;
  }
}
module.exports = {
  remind,
  start() {
    if (!mail.on) return;
    check();
    setInterval(check, 3600e3).unref();
  },
};
