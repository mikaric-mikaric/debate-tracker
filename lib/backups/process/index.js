'use strict';
// Makes a backup: node index.js db <new file>, or node index.js zip <new file>
// This runs as its own process, because copying a large database takes some seconds, and the site would stand still.
// What it makes is only readable by this user (see umask in config.js).
const log = require('../../util/log');
const { copyTo } = require('./copy');
const { everything } = require('./everything');

const [kind, file] = process.argv.slice(2),
  report = message => process.send?.(message);

async function make() {
  if (kind === 'zip') await everything(file, report);
  else copyTo(file);
}
make().catch(e => {
  log('Making a backup:', e.message);
  report({ error: e.message });
  process.exitCode = 1;
});
