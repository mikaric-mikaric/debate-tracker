'use strict';
// Who outside a team may see something. A thing is shared with anyone who has its link ('public'), or only with people
// signed in to this site ('users'). Each link has a secret part that nobody can guess.
const { run } = require('../db');
const { Fail, missing } = require('../errors');
const { secret } = require('../util/secrets');

const newKey = () => secret(18);
const signedIn = user => !!user && !user.must_change;
// Whether this person may see something shared this way. Not shared at all is not found, never "sign in".
function canSee(share, user) {
  if (share === 'public' || (share === 'users' && signedIn(user))) return;
  if (share === 'users') throw new Fail(401, 'Sign in to see this.');
  throw missing();
}

// Someone's page of shared materials gets its secret link the first time something of theirs is shared
function ensureLibrary(userId) {
  run('UPDATE users SET library = ? WHERE id = ? AND library IS NULL', newKey(), userId);
}

module.exports = { newKey, signedIn, canSee, ensureLibrary };
