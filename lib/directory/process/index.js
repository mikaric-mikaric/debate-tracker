'use strict';
// This runs as its own process (see ../jobs.js): node index.js records, or node index.js motions
const log = require('../../util/log');

const WORK = {
  records: () => require('./records').lookUp(),
  motions: () => require('./motions').makeMotions(),
};
// If the app that started this is gone, this ends too. Listening for that alone must not keep this process open.
process.once('disconnect', () => process.exit(1));
process.channel?.unref();
const kind = process.argv[2];
WORK[kind]().catch(e => {
  log(`Debate Directory (${kind}):`, e.message);
  process.exit(1);
});
