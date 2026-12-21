'use strict';
const http = require('node:http');
const { log, get } = require('./db');
const reminders = require('./reminders');
const backup = require('./backup');
const { Fail, bad, denied } = require('./lib/common');
const { currentUser, WINDOW, cleanup } = require('./lib/sessions');
const google = require('./lib/google');
const records = require('./lib/records');
const speeches = require('./lib/speeches');
const accounts = require('./lib/accounts');
const pages = require('./lib/pages');
const feed = require('./lib/feed');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';

// Each part of the site brings its own routes. A route is { method, path, access, handle, body }:
// - path: a pattern for the address; its groups reach the handler as params[1], params[2] ...
// - access: 'public', 'temp' (signed in, also before the first password change), 'user' or 'admin'
// - handle({ req, res, user, params, data }): gives what is sent back as JSON. data is the JSON the browser sent.
// - body (optional): 'long' allows a longer JSON body; 'file' takes raw bytes, which the handler reads itself
const routes = [
  accounts,
  google,
  require('./lib/teams'),
  records,
  speeches,
  require('./lib/admin'),
  require('./lib/calendar'),
  require('./lib/feed'),
].flatMap(r => r.routes);
setInterval(() => {
  cleanup();
  google.cleanup();
  speeches.dropStale();
}, WINDOW).unref();

function body(req, max) {
  return new Promise((ok, no) => {
    const parts = [];
    let n = 0;
    req.on('data', c => {
      n += c.length;
      if (n <= max) parts.push(c);
    });
    req.on('end', () => {
      if (n > max) return no(new Fail(413, 'That is too much text.'));
      try {
        const v = JSON.parse(Buffer.concat(parts).toString() || '{}');
        if (!v || typeof v !== 'object') throw 0;
        ok(v);
      } catch {
        no(bad('The request was not valid.'));
      }
    });
    req.on('error', no);
  });
}
function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
async function handle(req, res) {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  const url = req.url.split('?')[0];
  if (google.googleOn && req.method === 'GET' && url === '/auth/google') return google.googleStart(req, res);
  if (google.googleOn && req.method === 'GET' && url === '/auth/google/link') return google.googleLink(req, res);
  if (google.googleOn && req.method === 'GET' && url === '/auth/google/callback')
    return google.googleCallback(req, res);
  if (url.startsWith('/cal/') && (req.method === 'GET' || req.method === 'HEAD')) return feed.serve(req, res, url);
  if (!url.startsWith('/api/')) return pages.serve(req, res, url);
  let params;
  const route = routes.find(r => r.method === req.method && (params = r.path.exec(url)));
  if (!route) throw new Fail(404, 'Not found.');
  let data = {};
  if (req.method !== 'GET') {
    // Other sites cannot send these requests with a person's session
    const site = req.headers['sec-fetch-site'];
    if (
      (site && site !== 'same-origin') ||
      !(route.body === 'file' ? /^application\/octet-stream$/ : /^application\/json\b/).test(
        req.headers['content-type'] || '',
      )
    )
      throw denied();
    if (route.body !== 'file') data = await body(req, route.body === 'long' ? 1500000 : 300000); // a long transcript needs more room
  }
  const user = currentUser(req),
    access = route.access;
  if (access !== 'public') {
    if (!user) throw new Fail(401, 'Sign in to continue.');
    if (access !== 'temp' && user.must_change) throw new Fail(403, 'Choose a new password first.');
    if (access === 'admin' && user.role !== 'admin') throw denied();
  }
  const out = await route.handle({ req, res, user, params, data });
  if (!res.headersSent) json(res, 200, out); // a download has sent its answer already
}
const server = http.createServer((req, res) =>
  handle(req, res).catch(e => {
    if (!(e instanceof Fail)) log(req.method, req.url.split('?')[0], e);
    if (res.headersSent || res.destroyed) return res.destroy();
    if (!req.complete) res.setHeader('Connection', 'close'); // stop receiving a refused upload
    json(res, e instanceof Fail ? e.status : 500, {
      error: e instanceof Fail ? e.message : 'Something went wrong on the server.',
    });
  }),
);
server.requestTimeout = 3600e3; // recordings can take a while on a slow connection
server.listen(PORT, HOST, () => {
  console.log(`Debate tracker is running on http://${HOST}:${PORT}`);
  speeches.startSpeech();
  records.lookUp(); // only for speakers whose first lookup was interrupted
  reminders.start();
  backup.start();
  accounts.firstAdmin().catch(e => log(e));
  if (!process.env.ADMIN_EMAIL && !get("SELECT 1 x FROM users WHERE role = 'admin'"))
    console.log('No admin yet. Run: node create-admin.js <email> "Full name"');
});
for (const s of ['SIGINT', 'SIGTERM'])
  process.on(s, () => {
    speeches.shutdown();
    server.close(() => process.exit(0));
    server.closeAllConnections();
  });
