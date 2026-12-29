'use strict';
// What happens to each request, from its arrival to its answer:
// 1. security headers; 2. the route for the address, or else a file from public/; 3. for changes, the check that the
// request comes from this site; 4. who is asking, and whether they may; 5. reading what they send; 6. the route's handler,
// whose result is sent as JSON.
const { Fail, denied } = require('../errors');
const { currentUser } = require('../accounts/sessions');
const { readJson } = require('./body');
const { sendJson, sendError } = require('./reply');
const { router } = require('./router');
const { servePage } = require('./pages');

// The page may load things from this site only, and runs no scripts written inside its HTML
const POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

// Other sites cannot send changes with a person's session: browsers say where a request comes from (Sec-Fetch-Site), and a
// form on another site cannot send these content types
function fromThisSite(req, route) {
  const site = req.headers['sec-fetch-site'],
    type = req.headers['content-type'] || '';
  return (
    (!site || site === 'same-origin') &&
    (route.body === 'file' ? type === 'application/octet-stream' : /^application\/json\b/.test(type))
  );
}
function checkAccess(access, user) {
  if (access === 'public') return;
  if (!user) throw new Fail(401, 'Sign in to continue.');
  if (user.must_change && access !== 'temp') throw new Fail(403, 'Choose a new password first.');
  if (access === 'admin' && user.role !== 'admin') throw denied();
}

function handler(routes) {
  const find = router(routes);
  async function handle(req, res) {
    res.setHeader('Content-Security-Policy', POLICY);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    const [address, search] = req.url.split(/\?(.*)/s),
      reading = req.method === 'GET' || req.method === 'HEAD', // HEAD is a GET whose answer has no body; Node leaves it out
      found = find(reading ? 'GET' : req.method, address);
    if (!found) {
      if (address.startsWith('/api/')) throw new Fail(404, 'Not found.');
      return servePage(req, res, address, search);
    }
    const { route, params } = found;
    if (!reading && !fromThisSite(req, route)) throw denied();
    let user = currentUser(req),
      data = {};
    checkAccess(route.access, user);
    if (!reading && route.body !== 'file') {
      data = await readJson(req, route.body === 'long');
      user = currentUser(req); // again: they may have been signed out, or got another role, while this arrived
      checkAccess(route.access, user);
    }
    const result = await route.handle({ req, res, user, params, data, query: new URLSearchParams(search) });
    // A handler that sends a file or a page has written its own answer
    if (!res.headersSent) await sendJson(req, res, 200, result, reading && route.access !== 'admin');
  }
  return (req, res) =>
    handle(req, res)
      .catch(e => sendError(req, res, e))
      .catch(() => res.destroy());
}

module.exports = { handler };
