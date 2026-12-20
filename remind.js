'use strict';
// For a daily cron job: node remind.js
require('./reminders').remind().then(n => console.log(`${n} reminder email${n === 1 ? '' : 's'} sent.`), e => { console.error(e.message); process.exitCode = 1; });
