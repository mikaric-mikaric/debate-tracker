'use strict';
// Work with Debate Directory's data files happens in a separate process (process/index.js), because they are large and the
// memory is freed again when it ends. One runs at a time, as both kinds of work download the same files.
const path = require('node:path');
const { fork } = require('node:child_process');

const LONGEST = 12 * 60e3; // a download that hangs does not block the next work for good
const KINDS = ['records', 'motions']; // records go first
const waiting = new Map(); // kind → what to call when it is done
let running = null, // the kind of work, and its process
  child = null,
  stopping = false;

// Runs one kind of work, or does nothing when it waits already. done(ok) is called at the end.
function start(kind, done) {
  waiting.set(kind, done);
  next();
}
function next() {
  const kind = KINDS.find(k => waiting.has(k));
  if (running || !kind || stopping) return;
  const done = waiting.get(kind);
  waiting.delete(kind);
  running = kind;
  let ended = false;
  const end = ok => {
    if (ended || stopping) return;
    ended = true;
    clearTimeout(limit);
    running = child = null;
    done(ok);
    next();
  };
  const mine = (child = fork(path.join(__dirname, 'process', 'index.js'), [kind])),
    limit = setTimeout(() => mine.kill('SIGKILL'), LONGEST);
  mine.on('exit', code => end(code === 0)).on('error', () => end(false));
  limit.unref();
}
const busy = kind => running === kind || waiting.has(kind);
// When the app stops, so does this work: it needs much memory. Files are only replaced by complete ones, and records that
// were asked for are looked up after the next start.
function shutdown() {
  stopping = true;
  child?.kill('SIGKILL');
}

module.exports = { start, busy, shutdown };
