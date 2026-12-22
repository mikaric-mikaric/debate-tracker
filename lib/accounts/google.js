'use strict';
// Sign in with Google. The person goes to Google and comes back with a code, which the server exchanges for a token that
// says who they are. Someone new chooses a role first; someone whose email already has an account types its password once.
const crypto = require('node:crypto');
const { EMAIL, BASE_URL, google } = require('../config');
const { get, run } = require('../db');
const { Fail, bad } = require('../errors');
const { typedPassword, langOf, FIELD } = require('../checks');
const { lookUp } = require('../directory/records');
const log = require('../util/log');
const { secret, sha } = require('../util/secrets');
const { checkPassword } = require('./passwords');
const { cookieOf, currentUser, setCookie, startSession, ipOf } = require('./sessions');
const tries = require('./tries');
const { byEmail, addUser } = require('./users');

const BACK = BASE_URL + '/auth/google/callback'; // where Google sends the person after they signed in there
const TEN_MINUTES = 600; // in seconds
const MAX_WAITING = 10000; // unfinished sign-ins kept in memory

const pending = new Map(); // Google accounts that still need a role, or the password of an existing account
// Signed-in people connecting Google from their profile, by the sign-in's state. The session cookie is not sent
// when Google sends the person back, so the server remembers who started.
const linking = new Map();

const OAUTH = 'Path=/auth/google; SameSite=Lax'; // Lax, because the person comes back here from Google
function redirect(res, to) {
  res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' });
  res.end();
}

// Sends the person to Google. user is set when someone who is signed in connects Google from their profile.
function start(req, res, user) {
  const [state, nonce, verifier] = [secret(), secret(), secret()];
  if (user && linking.size < MAX_WAITING)
    linking.set(sha(state), { user: user.id, until: Date.now() + TEN_MINUTES * 1000 });
  setCookie(req, res, [state, nonce, verifier].join('.'), TEN_MINUTES, 'gstate', OAUTH);
  redirect(
    res,
    'https://accounts.google.com/o/oauth2/v2/auth?' +
      new URLSearchParams({
        client_id: google.id,
        redirect_uri: BACK,
        response_type: 'code',
        scope: 'openid email profile',
        prompt: 'select_account',
        state,
        nonce,
        code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
      }),
  );
}
// Exchanges the code for the person's details. The token comes straight from Google over HTTPS, so after these checks its
// content can be trusted without checking its signature.
async function detailsOf(code, nonce, verifier) {
  const answer = await fetch(google.tokenUrl, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({
      code,
      client_id: google.id,
      client_secret: google.secret,
      redirect_uri: BACK,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    }),
  });
  const j = await answer.json();
  if (!answer.ok) throw new Error(`Google answered ${answer.status}: ${j.error || ''} ${j.error_description || ''}`);
  const c = JSON.parse(Buffer.from(j.id_token.split('.')[1], 'base64url').toString());
  if (
    !['https://accounts.google.com', 'accounts.google.com'].includes(c.iss) ||
    c.aud !== google.id ||
    !(c.exp * 1000 > Date.now()) ||
    c.nonce !== nonce ||
    typeof c.sub !== 'string' ||
    !c.sub
  )
    throw new Error('Google sent a token that did not pass the checks.');
  return {
    sub: c.sub,
    name: String(c.name || ''),
    email: c.email_verified === true ? String(c.email || '').toLowerCase() : '',
  };
}
// The person comes back from Google
async function comeBack({ req, res, query }) {
  const [state, nonce, verifier] = (cookieOf(req, 'gstate') || '').split('.');
  setCookie(req, res, '', 0, 'gstate', OAUTH);
  if (!verifier || query.get('state') !== state) return redirect(res, '/#google-failed'); // the sign-in must have started in this browser
  const link = linking.get(sha(state));
  linking.delete(sha(state));
  if (query.get('error')) return redirect(res, link ? '/#profile' : '/#google-cancelled');
  let who;
  try {
    who = await detailsOf(query.get('code') || '', nonce, verifier);
  } catch (e) {
    log('Google sign-in failed:', e.message);
    return redirect(res, link ? '/#google-link-failed' : '/#google-failed');
  }
  if (link) return link.until > Date.now() ? connect(res, link.user, who) : redirect(res, '/#google-link-failed');
  const u = get('SELECT * FROM users WHERE google_sub = ?', who.sub);
  if (u) {
    startSession(req, res, u.id);
    return redirect(res, '/');
  }
  if (!EMAIL.test(who.email) || pending.size > MAX_WAITING) return redirect(res, '/#google-failed');
  const t = secret();
  pending.set(sha(t), { ...who, name: who.name.slice(0, 100), until: Date.now() + tries.WINDOW });
  setCookie(req, res, t, tries.WINDOW / 1000, 'gnew');
  redirect(res, '/#google');
}
// Connects Google to an account that is signed in. Only a Google account with the same, confirmed email may be connected.
function connect(res, id, who) {
  const u = get('SELECT * FROM users WHERE id = ?', id);
  if (!u) return redirect(res, '/');
  if (who.email !== u.username.toLowerCase()) return redirect(res, '/#google-other-email');
  const other = get('SELECT id FROM users WHERE google_sub = ?', who.sub);
  if (other && other.id !== u.id) return redirect(res, '/#google-taken');
  run('UPDATE users SET google_sub = ?, verified = 1 WHERE id = ?', who.sub, u.id);
  return redirect(res, '/#google-connected');
}
function pendingOf(req) {
  const t = cookieOf(req, 'gnew'),
    p = t && pending.get(sha(t));
  if (!p || p.until < Date.now()) throw new Fail(410, 'This Google sign-in has expired. Start again.');
  return p;
}
function cleanup() {
  for (const m of [pending, linking]) for (const [k, e] of m) if (e.until < Date.now()) m.delete(k);
}

// The addresses that Google sign-in itself uses. They exist only when it is set up.
const signIn = [
  { method: 'GET', path: '/auth/google', access: 'public', handle: ({ req, res }) => start(req, res) },
  // From the profile page, to connect Google to the account that is signed in
  {
    method: 'GET',
    path: '/auth/google/link',
    access: 'public',
    handle: ({ req, res }) => {
      const u = currentUser(req);
      if (!u || u.must_change) return redirect(res, '/');
      start(req, res, u);
    },
  },
  { method: 'GET', path: '/auth/google/callback', access: 'public', handle: comeBack },
];

const routes = [
  ...(google.on ? signIn : []),
  // Finishing the sign-in on the page
  {
    method: 'GET',
    path: '/api/google',
    access: 'public',
    handle: ({ req }) => {
      const p = pendingOf(req);
      return { email: p.email, name: p.name, existing: !!byEmail(p.email) };
    },
  },
  {
    method: 'POST',
    path: '/api/google',
    access: 'public',
    handle: async ({ req, res, data }) => {
      const p = pendingOf(req),
        u = byEmail(p.email);
      let id = u?.id;
      if (u) {
        // Sign-up does not verify emails, so a matching address alone does not prove that both accounts belong to the same person
        if (u.google_sub)
          throw bad('That email is already connected to a different Google account. Ask an admin for help.');
        const key = ipOf(req) + '|' + p.email;
        tries.limit(key, 10, tries.WRONG_PASSWORDS);
        if (!(await checkPassword(typedPassword(data.password), u.password))) throw new Fail(401, 'Wrong password.');
        tries.clear(key);
        run('UPDATE users SET google_sub = ?, verified = 1 WHERE id = ? AND google_sub IS NULL', p.sub, u.id);
      } else {
        if (!['speaker', 'coach'].includes(data.role)) throw bad('Choose speaker or coach.');
        id = addUser({
          email: p.email,
          name: FIELD.name(data.name),
          role: data.role,
          googleSub: p.sub,
          lang: langOf(data.lang),
        }).id;
      }
      lookUp();
      pending.delete(sha(cookieOf(req, 'gnew')));
      setCookie(req, res, '', 0, 'gnew');
      startSession(req, res, id);
      return {};
    },
  },
];

module.exports = { routes, cleanup };
