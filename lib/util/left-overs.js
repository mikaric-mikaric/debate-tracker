'use strict';
// Deletes files that a stop in the middle of something left behind: those in a folder that nobody has written to for a
// while. Newer files stay, because during a restart the old app can still be using them for a moment.
const fs = require('node:fs');
const path = require('node:path');

const AGE = 15 * 60e3;

function dropLeftOvers(folder, stillUsed = new Set()) {
  if (!fs.existsSync(folder)) return;
  for (const name of fs.readdirSync(folder)) {
    const file = path.join(folder, name);
    if (stillUsed.has(file)) continue;
    const written = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs; // nothing if it has just been deleted
    if (written < Date.now() - AGE) fs.rmSync(file, { force: true });
  }
}

module.exports = { dropLeftOvers };
