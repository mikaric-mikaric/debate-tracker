'use strict';
// Connections: what is kept and compressed, what is refused, and what happens when someone is slow, leaves or sends too much
const { sharedSite, startSite, ok, no, until } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const net = require('node:net');
const zlib = require('node:zlib');
const { setTimeout: pause } = require('node:timers/promises');

const site = sharedSite({ BODY_TIME_MS: '700' });

test('unchanged GET answers cost only a short "not modified"', async () => {
  const coach = await site.signUp('etag', 'coach');
  const first = await ok(coach('GET', '/me'));
  const tag = first.headers.get('etag');
  assert.match(tag, /^W\/"[\w-]+"$/);
  assert.equal(first.headers.get('cache-control'), 'private, no-cache', 'only the browser keeps it, and asks again');
  // The browser asks with the tag it has: the same data gives 304 and no body
  for (const sent of [tag, tag.slice(2), `"other", ${tag}`, '*']) {
    const again = await coach('GET', '/me', null, { 'If-None-Match': sent });
    assert.equal(again.status, 304, sent);
    assert.equal(again.file.length, 0);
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
  const other = await site.signUp('other', 'coach');
  assert.equal((await other('GET', '/me', null, { 'If-None-Match': changed.headers.get('etag') })).status, 200);
  // Errors and changes are never kept
  const out = await site.client()('GET', '/me', null, { 'If-None-Match': '*' });
  assert.equal(out.status, 401);
  assert.equal(out.headers.get('cache-control'), 'no-store');
  assert.equal(out.headers.get('etag'), null);
  const put = await ok(coach('PUT', '/me/language', { lang: 'en' }));
  assert.equal(put.headers.get('cache-control'), 'no-store');
  // Signing out empties what the browser kept
  const bye = await ok(coach('POST', '/logout'));
  assert.equal(bye.headers.get('clear-site-data'), '"cache"');
});

test('how the server answers what it refuses', async () => {
  const raw = (method, url, headers, body) =>
    fetch(site.root + url, { method, headers, body }).then(async r => ({
      status: r.status,
      headers: r.headers,
      body: await r.text(),
    }));
  const json = { 'Content-Type': 'application/json' };
  let r = await raw('GET', '/api/nothing-here');
  assert.equal(r.status, 404);
  assert.deepEqual(JSON.parse(r.body), { error: 'Not found.' });
  assert.equal(r.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'.*frame-ancestors 'none'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('referrer-policy'), 'same-origin');
  assert.equal((await raw('DELETE', '/api/login', json)).status, 404, 'a known address with another method');
  assert.equal((await raw('PUT', '/api/config', json, '{}')).status, 404);

  // Other sites cannot send requests with a session, nor forms, which cannot send JSON
  const login = JSON.stringify({ email: 'boss@x.org', password: 'wrong' });
  for (const from of ['cross-site', 'same-site', 'none']) {
    r = await raw('POST', '/api/login', { ...json, 'Sec-Fetch-Site': from }, login);
    assert.equal(r.status, 403, from);
    assert.equal(JSON.parse(r.body).error, 'You do not have permission to do that.');
  }
  assert.equal((await raw('POST', '/api/login', { ...json, 'Sec-Fetch-Site': 'same-origin' }, login)).status, 401);
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x'])
    assert.equal((await raw('POST', '/api/login', { 'Content-Type': type }, login)).status, 403, type);
  assert.equal(
    (await raw('POST', '/api/login', { 'Content-Type': 'application/json; charset=utf-8' }, login)).status,
    401,
  );
  // A file upload takes raw bytes only, and JSON takes JSON only
  const coach = await site.signUp('coach', 'coach');
  await site.signUp('pupil', 'speaker');
  r = await coach('POST', '/ref-files?name=a.txt', 'hello', json);
  assert.equal(r.status, 403);
  r = await coach('POST', '/login', '{}', { 'Content-Type': 'application/octet-stream' });
  assert.equal(r.status, 403);

  // What is sent must be a JSON object, and not too large
  for (const body of ['{', 'null', '"text"', '12'])
    assert.deepEqual(
      [(r = await raw('POST', '/api/login', json, body)).status, JSON.parse(r.body).error],
      [400, 'The request was not valid.'],
      body,
    );
  r = await raw('POST', '/api/login', json, JSON.stringify({ email: 'x'.repeat(300001) }));
  assert.deepEqual([r.status, JSON.parse(r.body).error], [413, 'That is too much text.']);
  // A long import fits in a longer request, up to 1.5 MB
  const team = (await ok(coach('POST', '/teams', { name: 'Solo', emails: ['pupil@x.org'] }))).id,
    lines = n => Array.from({ length: n }, (_, i) => `THW motion ${i} ` + 'x'.repeat(980)).join('\n');
  r = await ok(coach('POST', '/motions/import', { lines: lines(400), teams: [team] }));
  assert.equal(r.added, 400, 'about 400 KB');
  r = await no(coach('POST', '/motions/import', { lines: lines(1600), teams: [team] }), 413);
  assert.equal(r.error, 'That is too much text.');

  // A refused upload is answered at once, and the connection is closed, so the rest is not sent for nothing
  const answer = await new Promise((yes, fail) => {
    const q = http.request(site.root + '/api/ref-files?name=big.txt', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': 21 * 1024 * 1024,
        cookie: coach.cookie(),
      },
    });
    q.on('response', res => {
      let b = '';
      res
        .on('data', d => (b += d))
        .on('end', () => yes({ status: res.statusCode, connection: res.headers.connection, b }));
    });
    q.on('error', fail);
    q.write('a'.repeat(1000));
  });
  assert.deepEqual(answer, {
    status: 413,
    connection: 'close',
    b: JSON.stringify({ error: 'This file is larger than 20 MB.' }),
  });
});

test('large answers are compressed, small ones are not', async () => {
  const c = await site.signUp('zip', 'coach');
  await site.signUp('zip-pupil', 'speaker');
  const team = (await ok(c('POST', '/teams', { name: 'Zip', emails: ['zip-pupil@x.org'] }))).id,
    lines = Array.from({ length: 50 }, (_, i) => 'THW send motion number ' + i).join('\n');
  await ok(c('POST', '/motions/import', { lines, teams: [team] }));
  // Without fetch, which would unpack it
  const get = (url, headers) =>
    new Promise((yes, fail) =>
      http
        .get(site.root + '/api' + url, { headers: { cookie: c.cookie(), ...headers } }, r => {
          const parts = [];
          r.on('data', d => parts.push(d)).on('end', () => yes({ headers: r.headers, body: Buffer.concat(parts) }));
        })
        .on('error', fail),
    );
  const url = `/teams/${team}/motions`,
    plain = await get(url, {}),
    zipped = await get(url, { 'Accept-Encoding': 'gzip, deflate, br' });
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal(zipped.headers['content-encoding'], 'gzip');
  assert.equal(zipped.headers.vary, 'Accept-Encoding');
  assert.ok(zipped.body.length < plain.body.length / 4);
  assert.deepEqual(JSON.parse(zlib.gunzipSync(zipped.body)), JSON.parse(plain.body));
  assert.equal(plain.headers.etag, zipped.headers.etag, 'the same contents');
  assert.equal((await get(url, { 'Accept-Encoding': 'gzip;q=0' })).headers['content-encoding'], undefined);
  assert.equal((await get('/config', { 'Accept-Encoding': 'gzip' })).headers['content-encoding'], undefined);
});

test('HEAD answers like GET, without the contents', async () => {
  for (const url of ['/', '/api/config']) {
    const [head, get] = [await fetch(site.root + url, { method: 'HEAD' }), await fetch(site.root + url)];
    assert.equal(head.status, 200, url);
    assert.equal(await head.text(), '');
    assert.equal(head.headers.get('etag'), get.headers.get('etag'));
  }
});

test('a request body that is too long, or never ends, is refused without waiting for the rest', async () => {
  const c = await site.signUp('body', 'speaker'),
    json = { 'Content-Type': 'application/json' };
  const long = c.open('PUT', '/me/name', json);
  long.req.write('{"name":"' + 'a'.repeat(400000));
  assert.equal((await long.answer).status, 413); // comes while the request is still open
  const slow = c.open('PUT', '/me/name', json);
  slow.req.write('{"name":');
  const slowLong = c.open('PUT', '/references/1/text', json); // a long text gets more time
  slowLong.req.write('{"text":');
  await no(slow.answer, 408);
  assert.equal(await Promise.race([slowLong.answer, pause(300).then(() => 'waiting')]), 'waiting');
  // Someone who is not signed in is refused before they send anything
  const stranger = site.client().open('PUT', '/me/name', json);
  stranger.req.flushHeaders();
  await no(stranger.answer, 401);
  for (const { req } of [long, slow, slowLong, stranger]) req.destroy();
  await ok(c('PUT', '/me/name', { name: 'Still here' }), 'the server goes on working');
});

test('someone who is still sending gets the answer first; the connection closes a moment later', async () => {
  const { hostname, port } = new URL(site.root);
  // Asks to send size bytes. Gives the connection, and what has come back on it so far.
  const begin = async size => {
    const c = net.connect(port, hostname),
      seen = { text: '', error: null, closed: false };
    c.setEncoding('utf8')
      .on('data', d => (seen.text += d))
      .on('error', e => (seen.error = e.code))
      .on('close', () => (seen.closed = true));
    c.write(`POST /api/login HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: ${size}\r\n\r\n`);
    await until(() => seen.text.endsWith('}'), 'The answer');
    assert.match(seen.text, /^HTTP\/1\.1 413 [^]*connection: close[^]*That is too much text\./i);
    return { c, seen };
  };
  const size = 2e6,
    whole = await begin(size);
  await pause(100); // the answer has arrived, and the rest is still on its way
  assert.equal(whole.seen.closed, false);
  whole.c.write('a'.repeat(size));
  await until(() => whole.seen.closed, 'The end of the connection');
  assert.equal(whole.seen.error, null, 'nothing went wrong while they were sending');

  const endless = await begin(1e12),
    began = Date.now(),
    more = setInterval(() => endless.c.writable && endless.c.write('a'.repeat(50000)), 20);
  await until(() => endless.seen.closed, 'The end of an endless connection');
  clearInterval(more);
  assert.ok(Date.now() - began < 3000);
});

test('people who leave in the middle do not fill the log or stop the server', async () => {
  const before = site.said;
  for (const [url, type] of [
    ['/login', 'application/json'],
    ['/ref-files?name=a.txt', 'application/octet-stream'],
  ]) {
    const c = await site.signUp('left' + type.length, 'coach'),
      { req } = c.open('POST', url, { 'Content-Type': type, 'Content-Length': 100000 });
    req.on('error', () => {});
    req.write('{"email":');
    await new Promise(z => setTimeout(z, 100));
    req.destroy();
  }
  // Something that is not HTTP at all
  const { port } = new URL(site.root),
    noise = net.connect(port, '127.0.0.1', () => noise.write('\u0000\u0001 nonsense\r\n\r\n'));
  noise.on('error', () => {});
  await new Promise(yes => noise.on('close', yes).resume());
  await ok(site.client()('GET', '/config'));
  assert.equal(site.said, before);
});

test('hundreds of people at the same time', async () => {
  const c = await site.signUp('crowd', 'coach'),
    answers = await Promise.all(Array.from({ length: 400 }, () => c.raw('/me').then(r => r.status)));
  assert.ok(answers.every(status => status === 200));
});

test('stopping: requests in progress finish, waiting connections do not hold it up', async t => {
  const s = await startSite(t),
    c = await s.signUp('ana', 'speaker'); // leaves a connection open, for the next request
  const half = c.open('PUT', '/me/name', { 'Content-Type': 'application/json' });
  half.req.write('{"name":');
  await new Promise(z => setTimeout(z, 100));
  const began = Date.now(),
    stopped = s.stop();
  await new Promise(z => setTimeout(z, 100));
  half.req.end('"Ana B"}');
  assert.equal((await half.answer).status, 200);
  await stopped;
  assert.ok(Date.now() - began < 4000, `${Date.now() - began} ms`);
});

test('a port that is already used gives a clear message', async t => {
  const second = startSite(t, { PORT: new URL(site.root).port });
  await assert.rejects(second, /Port \d+ is already in use/);
});
