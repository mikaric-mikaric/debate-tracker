'use strict';
// Work with Debate Directory's data files happens in a separate process (process/index.js), because they are large and the
// memory is freed again when it ends. One runs at a time, as both kinds of work download the same files.
const path = require('node:path');
const { fork } = require('node:child_process');

const LONGEST = 12 * 60e3; // a download that hangs does not block the next work for good
const KINDS = ['records', 'motions']; // records go first
const waiting = new Map(); // kind → what to call when it is done
let running = null;

// Runs one kind of work, or does nothing when it waits already. done(ok) is called at the end.
function start(kind, done) {
  waiting.set(kind, done);
  next();
}
function next() {
  const kind = KINDS.find(k => waiting.has(k));
  if (running || !kind) return;
  const done = waiting.get(kind);
  waiting.delete(kind);
  running = kind;
  let ended = false;
  const end = ok => {
    if (ended) return;
    ended = true;
    clearTimeout(limit);
    running = null;
    done(ok);
    next();
  };
  const child = fork(path.join(__dirname, 'process', 'index.js'), [kind])
      .on('exit', code => end(code === 0))
      .on('error', () => end(false)),
    limit = setTimeout(() => child.kill('SIGKILL'), LONGEST);
  limit.unref();
}
const busy = kind => running === kind || waiting.has(kind);

module.exports = { start, busy };
