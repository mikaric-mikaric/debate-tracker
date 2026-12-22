'use strict';
// This runs as its own process (see ../jobs.js): node index.js records, or node index.js motions
const log = require('../../util/log');

const WORK = {
  records: () => require('./records').lookUp(),
  motions: () => require('./motions').makeMotions(),
};
const kind = process.argv[2];
WORK[kind]().catch(e => {
  log(`Debate Directory (${kind}):`, e.message);
  process.exit(1);
});
