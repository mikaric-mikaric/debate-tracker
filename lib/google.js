'use strict';
// Sign in with Google
const crypto = require('node:crypto');
const { EMAIL, log, get, run } = require('../db');
const { Fail, bad, langOf, sha, FIELD } = require('./common');
const {
  cookieOf,
  currentUser,
  setCookie,
  startSession,
  ipOf,
  WINDOW,
  tries,
  attempts,
  addAttempt,
} = require('./sessions');
const { checkPassword } = require('../db');
const records = require('./records');

const GOOGLE = {
  id: process.env.GOOGLE_CLIENT_ID || '',
  secret: process.env.GOOGLE_CLIENT_SECRET || '',
  base: (process.env.BASE_URL || '').replace(/\/+$/, ''),
  token: process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token',
}; // the token address changes only in tests
const googleOn = !!(
  GOOGLE.id &&
  GOOGLE.secret &&
  /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(GOOGLE.base)
);
if ((GOOGLE.id || GOOGLE.secret) && !googleOn)
  console.error(
    'Google sign-in is off. It needs GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and BASE_URL, and BASE_URL must start with https:// (http:// works only for localhost).',
  );

/* ---------- Google sign-in ---------- */
const pending = new Map(); // Google accounts that still need a role, or the password of an existing account
// Signed-in people connecting Google from their profile, by the sign-in's state. The session cookie is not sent
// when Google sends the person back, so the server remembers who started.
const linking = new Map();
const OAUTH = 'Path=/auth/google; SameSite=Lax'; // Lax, because the person comes back here from Google
function redirect(res, to) {
  res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' });
  res.end();
}
function googleStart(req, res, user) {
  const [state, nonce, verifier] = [0, 0, 0].map(() => crypto.randomBytes(32).toString('base64url'));
  if (user && linking.size < 10000) linking.set(sha(state), { user: user.id, until: Date.now() + 600000 });
  setCookie(req, res, [state, nonce, verifier].join('.'), 600, 'gstate', OAUTH);
  redirect(
    res,
    'https://accounts.google.com/o/oauth2/v2/auth?' +
      new URLSearchParams({
        client_id: GOOGLE.id,
        redirect_uri: GOOGLE.base + '/auth/google/callback',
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
// From the profile page: connects Google to the account that is signed in
function googleLink(req, res) {
  const u = currentUser(req);
  if (!u || u.must_change) return redirect(res, '/');
  googleStart(req, res, u);
}
async function googleCallback(req, res) {
  const q = new URL(req.url, 'http://x').searchParams,
    [state, nonce, verifier] = (cookieOf(req, 'gstate') || '').split('.');
  setCookie(req, res, '', 0, 'gstate', OAUTH);
  if (!verifier || q.get('state') !== state) return redirect(res, '/#google-failed'); // the sign-in must have started in this browser
  const link = linking.get(sha(state));
  linking.delete(sha(state));
  if (q.get('error')) return redirect(res, link ? '/#profile' : '/#google-cancelled');
  let c;
  try {
    const r = await fetch(GOOGLE.token, {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({
        code: q.get('code') || '',
        client_id: GOOGLE.id,
        client_secret: GOOGLE.secret,
        redirect_uri: GOOGLE.base + '/auth/google/callback',
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(`Google answered ${r.status}: ${j.error || ''} ${j.error_description || ''}`);
    // The token comes straight from Google over HTTPS, so its content can be read after these checks
    c = JSON.parse(Buffer.from(j.id_token.split('.')[1], 'base64url').toString());
    if (
      !['https://accounts.google.com', 'accounts.google.com'].includes(c.iss) ||
      c.aud !== GOOGLE.id ||
      !(c.exp * 1000 > Date.now()) ||
      c.nonce !== nonce ||
      typeof c.sub !== 'string' ||
      !c.sub
    )
      throw new Error('Google sent a token that did not pass the checks.');
  } catch (e) {
    log('Google sign-in failed:', e.message);
    return redirect(res, link ? '/#google-link-failed' : '/#google-failed');
  }
  if (link) return link.until > Date.now() ? connect(res, link.user, c) : redirect(res, '/#google-link-failed');
  const u = get('SELECT * FROM users WHERE google_sub = ?', c.sub);
  if (u) {
    startSession(req, res, u.id);
    return redirect(res, '/');
  }
  const address = String(c.email || '').toLowerCase();
  if (c.email_verified !== true || !EMAIL.test(address)) return redirect(res, '/#google-failed');
  if (pending.size > 10000) return redirect(res, '/#google-failed');
  const t = crypto.randomBytes(32).toString('base64url');
  pending.set(sha(t), {
    sub: c.sub,
    email: address,
    name: String(c.name || '').slice(0, 100),
    until: Date.now() + WINDOW,
  });
  setCookie(req, res, t, WINDOW / 1000, 'gnew');
  redirect(res, '/#google');
}
// Only a Google account with the same, confirmed email may be connected (the user's choice)
function connect(res, id, c) {
  const u = get('SELECT * FROM users WHERE id = ?', id);
  if (!u) return redirect(res, '/');
  if (c.email_verified !== true || String(c.email || '').toLowerCase() !== u.username)
    return redirect(res, '/#google-other-email');
  const other = get('SELECT id FROM users WHERE google_sub = ?', c.sub);
  if (other && other.id !== u.id) return redirect(res, '/#google-taken');
  run('UPDATE users SET google_sub = ?, verified = 1 WHERE id = ?', c.sub, u.id);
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

const routes = [
  {
    method: 'GET',
    path: /^\/api\/google$/,
    access: 'public',
    handle: ({ req }) => {
      const p = pendingOf(req);
      return { email: p.email, name: p.name, existing: !!get('SELECT 1 x FROM users WHERE username = ?', p.email) };
    },
  },
  {
    method: 'POST',
    path: /^\/api\/google$/,
    access: 'public',
    handle: async ({ req, res, data }) => {
      const p = pendingOf(req),
        u = get('SELECT * FROM users WHERE username = ?', p.email);
      let id;
      if (u) {
        // Sign-up does not verify emails, so a matching address alone does not prove that both accounts belong to the same person
        if (u.google_sub)
          throw bad('That email is already connected to a different Google account. Ask an admin for help.');
        const key = ipOf(req) + '|' + p.email;
        if (attempts(key) >= 10) throw new Fail(429, 'Too many wrong passwords. Try again in 15 minutes.');
        addAttempt(key);
        if (!(await checkPassword(typeof data.password === 'string' ? data.password.slice(0, 200) : '', u.password)))
          throw new Fail(401, 'Wrong password.');
        tries.delete(key);
        run('UPDATE users SET google_sub = ?, verified = 1 WHERE id = ? AND google_sub IS NULL', p.sub, u.id);
        id = u.id;
      } else {
        if (!['speaker', 'coach'].includes(data.role)) throw bad('Choose speaker or coach.');
        id = Number(
          run(
            "INSERT INTO users (username, name, role, password, must_change, google_sub, verified, lang) VALUES (?, ?, ?, '', 0, ?, 1, ?)",
            p.email,
            FIELD.name(data.name),
            data.role,
            p.sub,
            langOf(data.lang),
          ).lastInsertRowid,
        );
      }
      records.lookUp();
      pending.delete(sha(cookieOf(req, 'gnew')));
      setCookie(req, res, '', 0, 'gnew');
      startSession(req, res, id);
      return {};
    },
  },
];

module.exports = { GOOGLE, googleOn, googleStart, googleLink, googleCallback, cleanup, routes };
