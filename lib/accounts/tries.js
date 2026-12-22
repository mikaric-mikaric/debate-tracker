'use strict';
// Limits on how often something may be tried, such as a wrong password, in 15 minutes. Kept in memory, so a restart
// starts the count again.
const { Fail } = require('../errors');

const WINDOW = 15 * 60e3;
const WRONG_PASSWORDS = 'Too many wrong passwords. Try again in 15 minutes.';
const tries = new Map(); // key → { n, until }

const count = key => {
  const e = tries.get(key);
  return e && e.until > Date.now() ? e.n : 0;
};
const add = key => tries.set(key, { n: count(key) + 1, until: Date.now() + WINDOW });
// Counts one more try, or stops the request with message when there were max already. Call it before slow work such as
// checking a password, so many guesses at the same moment do not slip through.
function limit(key, max, message) {
  if (count(key) >= max) throw new Fail(429, message);
  add(key);
}
const clear = key => tries.delete(key); // after a success
function undo(key) {
  const e = tries.get(key);
  if (e) e.n--;
}
function cleanup() {
  for (const [key, e] of tries) if (e.until < Date.now()) tries.delete(key);
}

module.exports = { WINDOW, WRONG_PASSWORDS, count, add, limit, clear, undo, cleanup };
