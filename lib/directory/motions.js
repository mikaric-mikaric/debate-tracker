'use strict';
// The motions of every round on Debate Directory. The other process writes them to a file about once a week, and only when
// someone looks at them: nothing runs in the background.
const fs = require('node:fs');
const path = require('node:path');
const { DATA_DIR, directory } = require('../config');
const { DAY } = require('../util/days');
const log = require('../util/log');
const { keyOf } = require('../motions/key');
const jobs = require('./jobs');

const FILE = path.join(DATA_DIR, 'directory', 'motions.json'),
  WEEK = 7 * DAY,
  RETRY = 3600e3; // after a failed download, the next try waits an hour
let current = null, // what read() gave, with the time of the file
  failedAt = 0;

// The file, made ready for searching. Each motion in it is [text, [type numbers], tournament, date, round]; see process/motions.js.
function read(time) {
  const { built, made, tags, list } = JSON.parse(fs.readFileSync(FILE, 'utf8')),
    lower = new Map(), // the same few tournaments and lists of types come back many times, so each is kept once
    once = (key, make) => lower.get(key) ?? (lower.set(key, make()), lower.get(key)),
    typesOf = new Map(); // a motion's types, by its text
  const motions = list.map(([text, types, tournament, date, round]) => {
    const m = {
      key: keyOf(text),
      text,
      types: once('types ' + types, () => types.map(n => tags[n])),
      tournament,
      tournamentKey: once('tournament ' + tournament, () => tournament.toLowerCase()),
      date,
      round,
    };
    if (!typesOf.has(m.key)) typesOf.set(m.key, m.types);
    return m;
  });
  return {
    state: 'ready',
    time,
    built,
    made,
    list: motions,
    typesOf,
    types: [...new Set(motions.flatMap(m => m.types))].sort(),
  };
}
const without = state => ({ state, list: [], typesOf: new Map(), types: [] });

// The motions as they are now. state: 'ready', 'pending', 'failed' or 'off'. An old list is used while a new one is made.
function motions() {
  if (!directory.on) return without('off');
  const time = fs.statSync(FILE, { throwIfNoEntry: false })?.mtimeMs;
  if (time && current?.time !== time)
    try {
      current = read(time);
    } catch (e) {
      log('Debate Directory motions could not be read:', e.message);
      current = null;
    }
  const old = !current || Date.now() - current.made > WEEK;
  if (old && !jobs.busy('motions') && Date.now() - failedAt > RETRY)
    jobs.start('motions', ok => {
      if (!ok) failedAt = Date.now();
    });
  return current ?? without(failedAt && !jobs.busy('motions') ? 'failed' : 'pending');
}

module.exports = { motions };
