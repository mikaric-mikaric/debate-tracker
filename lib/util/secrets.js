'use strict';
// Secrets that people carry in a cookie or a link. The database keeps the hash of the ones that sign someone in, so a
// copy of the database does not let anyone in.
const crypto = require('node:crypto');

const secret = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const sha = text => crypto.createHash('sha256').update(text).digest('hex');

module.exports = { secret, sha };
