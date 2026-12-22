'use strict';
// The motions of every round on Debate Directory, for the Motions tab: written to motions.json, newest first
const fs = require('node:fs');
const { DAY } = require('../../util/days');
const log = require('../../util/log');
const { file, read, readMeta, update, check } = require('./files');

const WEEK = 7 * DAY;

// Each motion is [text, [motion type numbers], tournament, date, round]. The same motion at the same tournament is kept once.
function motionsOf(D) {
  const out = [],
    seen = new Set();
  for (const t of D.tournaments) {
    if (!t?.rounds) continue;
    for (const r of t.rounds)
      for (const m of (Array.isArray(r?.[5]) && r[5]) || []) {
        const text = typeof m?.t === 'string' ? m.t.replace(/\s+/g, ' ').trim() : '';
        if (text.length < 8 || text.length > 1000) continue; // missing, or not a motion
        const k = text.toLowerCase() + '|' + t.n;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push([
          text,
          (m.tg || []).filter(n => typeof D.tags[n] === 'string'),
          t.n,
          t.d.slice(0, 10),
          String(r[2] ?? ''),
        ]);
      }
  }
  return out.sort((a, b) => (a[3] < b[3] ? 1 : a[3] > b[3] ? -1 : 0));
}
async function makeMotions() {
  const meta = readMeta();
  let D;
  // The site's files are downloaded again at most once a week for this; an older copy is used if the site cannot be reached
  if (!(Date.now() - meta.checked < WEEK) || !fs.existsSync(file('data')))
    try {
      D = (await update(meta))[0];
    } catch (e) {
      if (!meta.version) throw e;
      log('Debate Directory motions: using the older copy:', e.message);
    }
  if (!D) {
    D = read('data');
    check(D);
  }
  const list = motionsOf(D),
    out = file('motions');
  fs.writeFileSync(out + '.new', JSON.stringify({ built: D.built, made: Date.now(), tags: D.tags, list }));
  fs.renameSync(out + '.new', out);
}

module.exports = { makeMotions };
