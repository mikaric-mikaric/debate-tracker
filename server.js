'use strict';
// Starts the app: node server.js. The README explains the settings; docs/code.md explains how the code is put together.
const { PORT, HOST, problems } = require('./lib/config');
const { createFirstAdmin } = require('./lib/accounts/first-admin');
const google = require('./lib/accounts/google');
const links = require('./lib/accounts/links');
const sessions = require('./lib/accounts/sessions');
const tries = require('./lib/accounts/tries');
const backups = require('./lib/backups/backups');
const download = require('./lib/backups/download');
const directory = require('./lib/directory/jobs');
const records = require('./lib/directory/records');
const { createServer, closeServer } = require('./lib/http/server');
const reminders = require('./lib/mail/reminders');
const files = require('./lib/references/files');
const routes = require('./lib/routes');
const queue = require('./lib/speeches/queue');
const log = require('./lib/util/log');

problems.forEach(p => console.error(p));
for (const part of [files, download]) part.cleanup(); // also now, because some hosts stop the app when nobody uses it, long before the 15 minutes below

const server = createServer(routes);
server.on('error', e => {
  console.error(
    e.code === 'EADDRINUSE'
      ? `Port ${PORT} is already in use. Is the app running already? Another port can be set with PORT.`
      : e,
  );
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log(`Debate tracker is running on http://${HOST}:${server.address().port}`);
  queue.start();
  records.lookUp(); // only for speakers whose first lookup was interrupted
  reminders.start();
  backups.start();
  createFirstAdmin().catch(e => log(e));
});

// Removes what has expired
setInterval(() => {
  for (const part of [tries, sessions, links, google, files, download]) part.cleanup();
  queue.dropStale();
}, 15 * 60e3).unref();

for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    queue.shutdown();
    directory.shutdown();
    closeServer(server, () => process.exit(0));
  });
