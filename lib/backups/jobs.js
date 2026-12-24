'use strict';
// Starts the process that makes backups (process/index.js), one at a time
const path = require('node:path');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { limiter } = require('../util/limiter');

const LONGEST = 30 * 60e3; // no backup takes longer than this
const turn = limiter(1);

// kind: 'db' for a copy of the database, 'zip' for a backup with everything. hear gets what the process says meanwhile.
const make = (kind, file, hear = () => {}) =>
  turn(async () => {
    const child = fork(path.join(__dirname, 'process', 'index.js'), [kind, file], {
      timeout: LONGEST,
      killSignal: 'SIGKILL',
    });
    let error = 'It was stopped before it was ready. The server may be short of memory or disk space.';
    child.on('message', message => (message.error ? (error = message.error) : hear(message)));
    // Its last message can arrive after its end, but never after the connection to it is closed
    const [[code]] = await Promise.all([once(child, 'exit'), once(child, 'disconnect')]);
    if (code !== 0) throw new Error(error);
  });

module.exports = { make };
