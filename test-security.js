'use strict';
// Security and network checks: answers the browser may keep and revalidate, limits on uploads and request bodies,
// file names in downloads, calendar text, and how addresses count for the limits on tries.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { spawn } = require('node:child_process');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-security-')),
  PORT = 15900 + (process.pid % 1000), // each test file has its own range, as they run at the same time
  base = `http://127.0.0.1:${PORT}/api`;
const env = {
  ...process.env,
  DATA_DIR: dir,
  BACKUP_DIR: path.join(dir, 'backups'),
  PORT,
  HOST: '127.0.0.1',
  NODE_NO_WARNINGS: '1',
  BACKUP: 'off',
  TRANSCRIBE: 'off',
  DIRECTORY: 'off',
};
// The small functions are loaded here too, with a database of their own
const unitDir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-security-unit-'));
process.env.DATA_DIR = unitDir;
process.env.DIRECTORY = 'off';
const { esc } = require('./lib/feed');
const { ipOf } = require('./lib/sessions');

let server;
test.before(async () => {
  server = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => server.stdout.once('data', r));
});
test.after(() => {
  server.kill();
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(unitDir, { recursive: true, force: true });
});

const client = () => {
  let cookie = '';
  const c = async (method, url, data, headers = {}) => {
    const r = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', cookie, ...headers },
      body: method === 'GET' ? undefined : Buffer.isBuffer(data) ? data : JSON.stringify(data || {}),
    });
    const k = r.headers.get('set-cookie');
    if (k) cookie = k.split(';')[0];
    const text = await r.text();
    return {
      status: r.status,
      headers: r.headers,
      text,
      ...(/json/.test(r.headers.get('content-type')) ? JSON.parse(text) : {}),
    };
  };
  c.cookie = () => cookie;
  return c;
};
const ok = async p => {
  const r = await p;
  assert.equal(r.status, 200, r.error);
  return r;
};
async function signUp(name, role) {
  const c = client();
  await ok(c('POST', '/signup', { name, email: name + '@x.org', password: 'long-password-1', role }));
  return c;
}
const upload = (c, name, data) =>
  c('POST', '/ref-files?name=' + encodeURIComponent(name), Buffer.from(data), {
    'Content-Type': 'application/octet-stream',
  });
// A request whose body is sent in parts, and kept open until end() is called
function slow(method, url, cookie, type) {
  const req = http.request(`${base}${url}`, {
    method,
    headers: { cookie, 'Content-Type': type, 'Transfer-Encoding': 'chunked' },
  });
  const answer = new Promise((done, fail) => {
    req.on('response', r => {
      let text = '';
      r.on('data', d => (text += d)).on('end', () => done({ status: r.statusCode, text }));
    });
    req.on('error', fail);
  });
  return { req, answer };
}

test('unchanged GET answers cost only a short "not modified"', async () => {
  const coach = await signUp('etag', 'coach');
  const first = await ok(coach('GET', '/me'));
  const tag = first.headers.get('etag');
  assert.match(tag, /^W\/"[\w-]+"$/);
  assert.equal(first.headers.get('cache-control'), 'private, no-cache', 'only the browser keeps it, and asks again');
  // The browser asks with the tag it has: the same data gives 304 and no body
  for (const sent of [tag, tag.slice(2), `"other", ${tag}`, '*']) {
    const again = await coach('GET', '/me', null, { 'If-None-Match': sent });
    assert.equal(again.status, 304, sent);
    assert.equal(again.text, '');
    assert.equal(again.headers.get('etag'), tag);
  }
  assert.equal((await coach('GET', '/me', null, { 'If-None-Match': 'W/"old"' })).status, 200);
  // After a change the tag is different, so the old copy is not used
  await ok(coach('PUT', '/me/name', { name: 'Etag Two' }));
  const changed = await coach('GET', '/me', null, { 'If-None-Match': tag });
  assert.equal(changed.status, 200);
  assert.equal(changed.user.name, 'Etag Two');
  assert.notEqual(changed.headers.get('etag'), tag);
  // Another person's answer never matches this one's tag
  const other = await signUp('other', 'coach');
  assert.equal((await other('GET', '/me', null, { 'If-None-Match': changed.headers.get('etag') })).status, 200);
  // Errors and changes are never kept
  const out = await client()('GET', '/me', null, { 'If-None-Match': '*' });
  assert.equal(out.status, 401);
  assert.equal(out.headers.get('cache-control'), 'no-store');
  assert.equal(out.headers.get('etag'), null);
  const put = await ok(coach('PUT', '/me/language', { lang: 'en' }));
  assert.equal(put.headers.get('cache-control'), 'no-store');
  // Signing out empties what the browser kept
  const bye = await ok(coach('POST', '/logout'));
  assert.equal(bye.headers.get('clear-site-data'), '"cache"');
});

test('a coach can leave only a few uploads unused, and send two at a time', async () => {
  const coach = await signUp('uploader', 'coach');
  await signUp('pupil', 'speaker');
  const team = (await ok(coach('POST', '/teams', { name: 'Uploads', emails: ['pupil@x.org'] }))).id;
  const ids = [];
  for (let i = 0; i < 20; i++) ids.push((await ok(upload(coach, `n${i}.txt`, 'notes ' + i))).id);
  const full = await upload(coach, 'one-more.txt', 'more');
  assert.equal(full.status, 429, 'twenty files wait to be added already');
  assert.match(full.error, /without being added/);
  // Adding one to a team makes room again
  await ok(coach('POST', '/references', { file: ids[0], teams: [team] }));
  await ok(upload(coach, 'one-more.txt', 'more'));
  for (const id of ids.slice(1, 6)) await ok(coach('POST', '/references', { file: id, teams: [team] }));
  // Two uploads that are still arriving: a third waits
  const a = slow('POST', '/ref-files?name=a.txt', coach.cookie(), 'application/octet-stream'),
    b = slow('POST', '/ref-files?name=b.txt', coach.cookie(), 'application/octet-stream');
  a.req.write('first part ');
  b.req.write('first part ');
  await new Promise(r => setTimeout(r, 200));
  const third = await upload(coach, 'c.txt', 'third');
  assert.equal(third.status, 429);
  assert.match(third.error, /other uploads/);
  a.req.end('done');
  b.req.end('done');
  assert.equal((await a.answer).status, 200);
  assert.equal((await b.answer).status, 200);
  await ok(upload(coach, 'c.txt', 'third'), 'room again once they finished');
  // Someone else's limit is their own
  const other = await signUp('second', 'coach');
  await ok(upload(other, 'x.txt', 'mine'));
});

test('download names keep every character, safely', async () => {
  const coach = await signUp('names', 'coach');
  await signUp('reader', 'speaker');
  const team = (await ok(coach('POST', '/teams', { name: 'Names', emails: ['reader@x.org'] }))).id;
  const f = await ok(upload(coach, `Bob's (draft) *č".txt`, 'text'));
  await ok(coach('POST', '/references', { file: f.id, teams: [team] }));
  const ref = (await ok(coach('GET', `/teams/${team}/references`))).refs[0];
  const r = await coach('GET', `/references/${ref.id}/file`);
  assert.equal(r.status, 200);
  assert.equal(
    r.headers.get('content-disposition'),
    `attachment; filename="Bob's (draft) *__.txt"; filename*=UTF-8''Bob%27s%20%28draft%29%20%2A%C4%8D%22.txt`,
  );
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});

test('a request body that is too long is refused without reading it to the end', async () => {
  const c = await signUp('body', 'speaker');
  const s = slow('PUT', '/me/name', c.cookie(), 'application/json');
  s.req.write('{"name":"' + 'a'.repeat(400000));
  const r = await s.answer; // comes while the request is still open
  assert.equal(r.status, 413);
  s.req.destroy();
  // The server goes on working
  await ok(c('PUT', '/me/name', { name: 'Still here' }));
});

test('calendar text cannot start a line of its own', () => {
  assert.equal(esc('a\r\nb\nc\rd'), 'a\\nb\\nc\\nd');
  assert.equal(esc('x;y,z\\'), 'x\\;y\\,z\\\\');
  assert.ok(!/[\r\n]/.test(esc('Team\rBEGIN:VEVENT\rSUMMARY:x')));
});

test('an IPv6 block counts as one address for the limits on tries', () => {
  const of = a => ipOf({ headers: {}, socket: { remoteAddress: a } });
  assert.equal(of('2001:db8:1:2:3:4:5:6'), '2001:db8:1:2::/64');
  assert.equal(of('2001:db8:1:2::99'), '2001:db8:1:2::/64');
  assert.equal(of('2001:DB8:0001:0002:ffff::1'), '2001:db8:1:2::/64');
  assert.equal(of('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(of('fe80::1%eth0'), 'fe80:0:0:0::/64');
  assert.equal(of('::ffff:192.0.2.7'), '::ffff:192.0.2.7', 'IPv4 written as IPv6 stays one address');
  assert.equal(of('192.0.2.7'), '192.0.2.7');
});
