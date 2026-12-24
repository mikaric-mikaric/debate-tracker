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
async function fail(e) {
  log('Making a backup:', e.message);
  process.exitCode = 1;
  if (process.send) await new Promise(sent => process.send({ error: e.message }, sent));
}
// The app waits for the end of this process, so it must not depend on what else is loaded here. LiteSpeed, the web server
// of many cPanel hosts, puts code of its own into each Node process that the app starts. That code waits for the app to
// end, and would keep this process open for good after the backup is ready.
make()
  .catch(fail)
  .finally(() => process.exit());
