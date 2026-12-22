'use strict';
// Passwords are kept only as scrypt hashes, each with its own salt.
const crypto = require('node:crypto');
const { limiter } = require('../util/limiter');
const { Fail } = require('../errors');

const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
// Each hash takes about a tenth of a second and 32 MB of memory, on purpose. Two at a time leave room for everything else
// that Node does in its four helper threads (files, compressed answers). When a whole class signs in at once, the others
// wait in line; a line of more than 100 is not normal use.
const turn = limiter(2, 100, () => new Fail(503, 'The server is busy. Try again in a moment.'));
const scrypt = (pw, salt) =>
  turn(
    () =>
      new Promise((ok, no) =>
        crypto.scrypt(String(pw).normalize('NFKC'), salt, 32, COST, (e, k) => (e ? no(e) : ok(k))),
      ),
  );
async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return salt.toString('hex') + ':' + (await scrypt(pw, salt)).toString('hex');
}
async function checkPassword(pw, stored) {
  // No account, or an account that only uses Google. This takes as long as a wrong password, so the time gives nothing away.
  if (!stored) {
    await scrypt(pw, Buffer.alloc(16));
    return false;
  }
  const [salt, key] = stored.split(':');
  return crypto.timingSafeEqual(await scrypt(pw, Buffer.from(salt, 'hex')), Buffer.from(key, 'hex'));
}
// No look-alike characters, because people will read these aloud or retype them
function tempPassword() {
  const c = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 14 }, () => c[crypto.randomInt(c.length)]).join('');
}

module.exports = { hashPassword, checkPassword, tempPassword };
