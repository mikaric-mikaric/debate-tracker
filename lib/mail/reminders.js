'use strict';
// Emails speakers the day before something is due. Each person gets one email that lists everything, and each item is
// mentioned once per due date. The app checks every hour; hosts that stop idle apps can run "node remind.js" daily.
const { EMAIL, BASE_URL, smtp } = require('../config');
const { get, all, run } = require('../db');
const Lang = require('../../public/lang.js');
const { serverDay } = require('../util/days');
const log = require('../util/log');
const { titleOf, oneLine } = require('../util/titles');
const { assignments, isDone } = require('../teams/homework');
const { send } = require('./mail');

// Speech homework that is due and not done, in the same shape as the rows for debates and materials
const homeworkDue = (today, tomorrow) =>
  assignments('h.due BETWEEN ? AND ?', today, tomorrow)
    .filter(r => !isDone(r))
    .map(r => ({
      ...get(
        `SELECT u.name, u.username email, u.lang, t.name team FROM users u, teams t
        WHERE u.id = ? AND t.id = ? AND u.verified = 1 AND u.reminders = 1`,
        r.user,
        r.team_id,
      ),
      id: r.id,
      user: r.user,
      due: r.due,
      motion: r.motion,
      kind: 'speech',
    }))
    .filter(
      r =>
        r.email &&
        !get(
          'SELECT 1 x FROM homework_reminders WHERE homework_id = ? AND user_id = ? AND due = ?',
          r.id,
          r.user,
          r.due,
        ),
    );
// Where it is noted that a reminder for this row was sent: the table, and the start of its first column's name
const NOTED = { speech: { table: 'homework_reminders', column: 'homework_id' } },
  notedIn = r => NOTED[r.kind] || { table: 'reminders', column: 'item_id' };

// Gives how many emails were { sent, failed }
async function remind() {
  if (!smtp.on) return { sent: 0, failed: 0 };
  const today = serverDay(),
    tomorrow = serverDay(1);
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
  for (const r of [...rows, ...homeworkDue(today, tomorrow)]) {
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
      r =>
        run(
          `INSERT OR IGNORE INTO ${notedIn(r).table} (${notedIn(r).column}, user_id, due) VALUES (?, ?, ?)`,
          r.id,
          r.user,
          r.due,
        ).changes,
    );
    if (!mine.length || !EMAIL.test(mine[0].email)) continue;
    const { name, email, lang } = mine[0],
      t = (key, ...args) => Lang.text(lang || 'en', key, args);
    const what = r =>
      [
        `- ${r.kind === 'speech' ? t('Speech homework: {0}', oneLine(r.motion)) : oneLine(titleOf(r))}`,
        `  ${t(r.due === today ? 'Due today' : 'Due tomorrow')}, ${r.team}`,
        ...(r.link ? [`  ${r.link}`] : []),
      ].join('\n');
    try {
      await send(
        email,
        mine.length === 1
          ? t(mine[0].due === today ? 'Due today on Debate tracker' : 'Due tomorrow on Debate tracker')
          : t('{0} things due soon on Debate tracker', mine.length),
        t(
          'Hi {0},\n\nStill to do:\n\n{1}\n\nTick them off when you are done: {2}\n\nTo stop these emails, open the site and choose Email reminders.\n',
          name,
          mine.map(what).join('\n\n'),
          BASE_URL,
        ),
        true,
      );
      sent++;
    } catch (e) {
      for (const r of mine)
        run(
          `DELETE FROM ${notedIn(r).table} WHERE ${notedIn(r).column} = ? AND user_id = ? AND due = ?`,
          r.id,
          r.user,
          r.due,
        );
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
function start() {
  if (!smtp.on) return;
  check();
  setInterval(check, 3600e3).unref();
}

module.exports = { remind, start };
