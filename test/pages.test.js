'use strict';
// The page's files: their addresses, compression and caching, and the privacy policy and terms
const { ROOT, sharedSite, startSite } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const zlib = require('node:zlib');

const site = sharedSite();
const PUBLIC = path.join(ROOT, 'public');
// Without fetch, which would unpack what is compressed
const get = (url, headers = {}) =>
  new Promise((yes, fail) =>
    http
      .get(site.root + url, { headers }, r => {
        const parts = [];
        r.on('data', d => parts.push(d)).on('end', () => {
          const body = Buffer.concat(parts);
          yes({ status: r.statusCode, headers: r.headers, body, text: body.toString() });
        });
      })
      .on('error', fail),
  );
const code = contents => crypto.createHash('sha256').update(contents).digest('hex').slice(0, 8);

test('files are compressed, and not sent again when unchanged', async () => {
  const plain = await get('/made/lang.js'),
    gz = await get('/made/lang.js', { 'Accept-Encoding': 'gzip, br;q=0' }),
    br = await get('/made/lang.js', { 'Accept-Encoding': 'gzip, deflate, br' });
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal(gz.headers['content-encoding'], 'gzip');
  assert.ok(zlib.gunzipSync(gz.body).equals(plain.body));
  assert.equal(br.headers['content-encoding'], 'br');
  assert.ok(zlib.brotliDecompressSync(br.body).equals(plain.body));
  assert.ok(br.body.length < plain.body.length / 3);
  const same = await get('/made/lang.js', { 'If-None-Match': br.headers.etag });
  assert.equal(same.status, 304);
  assert.equal(same.body.length, 0);
  assert.equal((await get('/made/lang.js', { 'If-None-Match': '"other"' })).status, 200);
  const font = await get('/fonts/archivo-latin.woff2', { 'Accept-Encoding': 'br' });
  assert.equal(font.headers['content-encoding'], undefined, 'compressed already');
  assert.equal(font.headers['content-type'], 'font/woff2');
});

test('only files of known kinds in public/ are sent', async () => {
  for (const url of ['/nothing.js', '/../package.json', '/%2e%2e/package.json', '/js/', '/privacy.html', '/.env', '//'])
    assert.equal((await get(url)).status, 404, url);
  assert.equal((await fetch(site.root + '/', { method: 'DELETE' })).status, 404);
  assert.equal((await get('/')).headers['content-type'], 'text/html; charset=utf-8');
});

test('files are named with a code from their contents, so no cache can serve an old copy after an update', async () => {
  const home = await get('/');
  assert.equal(home.headers['cache-control'], 'no-cache', 'the page itself is asked for each time');
  const named = [...home.text.matchAll(/(?:src|href)="(\/[\w./-]+)\?v=([0-9a-f]{8})"/g)];
  for (const f of ['/made/lang.js', '/rules.js', '/theme.js', '/look.js', '/made/style.css', '/made/main.js'])
    assert.ok(
      named.some(m => m[1] === f),
      f,
    );
  assert.doesNotMatch(home.text, /src="[^"?]*"/, 'no script without a code');
  for (const [, f, v] of named) {
    const r = await get(`${f}?v=${v}`);
    assert.equal(r.status, 200, f);
    assert.equal(code(r.body), v, f);
    assert.equal(r.headers['cache-control'], 'public, max-age=31536000, immutable', f);
    assert.equal((await get(`${f}?v=00000000`)).headers['cache-control'], 'no-cache', 'an old address is not kept');
  }
  // Pictures and fonts in the styles too
  const css = (await get('/made/style.css')).text,
    inside = [...css.matchAll(/url\((\/[^)?]+)(\?v=[0-9a-f]{8})?\)/g)];
  assert.ok(inside.length > 3);
  for (const [, f, v] of inside) {
    assert.ok(v, f);
    assert.equal((await get(f + v)).headers['cache-control'], 'public, max-age=31536000, immutable', f);
  }
  assert.doesNotMatch(css, /@import/, 'the parts are joined into one file');
});

// LiteSpeed on cPanel does this: what it finds in public/ never reaches the app. In 1.33.0 the page then got only parts of
// its scripts, and stayed at "Loading…".
test('the site also works when a web server in front of it sends the files in public/ itself', async () => {
  const pages = await Promise.all(['/', '/privacy', '/terms', '/made/style.css'].map(address => get(address)));
  const asked = new Set(
    pages.flatMap(p => [...p.text.matchAll(/(?:(?:src|href)="|url\()(\/[\w./-]+\.\w+)/g)].map(m => m[1])),
  );
  assert.ok(asked.size > 10);
  for (const f of asked) {
    const onDisk = path.join(PUBLIC, f);
    if (fs.existsSync(onDisk))
      assert.ok(fs.readFileSync(onDisk).equals((await get(f)).body), `${f} is not finished on the disk`);
    else assert.match(f, /^\/made\//);
  }
  assert.equal(fs.existsSync(path.join(PUBLIC, 'made')), false);
  // Passenger sends public/index.html for / and public/privacy.html for /privacy
  assert.deepEqual(
    fs.readdirSync(PUBLIC, { recursive: true }).filter(f => f.endsWith('.html')),
    [],
  );
});

test('the site can be installed as an app that opens without the address bar', async () => {
  const home = await get('/'),
    address = /<link rel="manifest" href="([^"]+)">/.exec(home.text)[1];
  assert.match(
    home.headers['content-security-policy'],
    /manifest-src 'self'/,
    'otherwise the browser does not load it',
  );
  const file = await get(address),
    app = JSON.parse(file.text);
  assert.equal(file.headers['content-type'], 'application/manifest+json');
  assert.equal(app.display, 'standalone');
  assert.equal((await get(app.start_url)).status, 200);
  for (const { src, sizes, type } of app.icons) {
    const icon = await get(src);
    assert.equal(icon.headers['content-type'], type, src);
    assert.equal(`${icon.body.readUInt32BE(16)}x${icon.body.readUInt32BE(20)}`, sizes, src); // as the PNG itself says
  }
});

test("the page's modules are one file, so a first visit asks for few files", async () => {
  const home = (await get('/')).text;
  assert.equal(
    [...home.matchAll(/(?:src|href)="\/[^"]+\?v=/g)].length,
    10,
    'styles, scripts, the logo and the manifest',
  );
  const all = (await get('/made/main.js')).text;
  const files = fs.readdirSync(path.join(PUBLIC, 'js'), { recursive: true }).filter(f => f.endsWith('.js'));
  for (const f of files.filter(f => f !== 'legal.js'))
    // that one is for the privacy policy and the terms
    assert.ok(all.includes(`/* ---------- /js/${f} ---------- */`), f);
  assert.doesNotMatch(all, /^(import|export)\b/m);
  const small = (await get('/made/legal.js')).text;
  assert.ok(small.includes('/* ---------- /js/tour/box.js ---------- */'));
  assert.ok(!small.includes('/js/team/'), 'the privacy policy and the terms load only a small part');
  for (const f of ['/js/core.js', '/js/main.js', '/css/base.css', '/style.css', '/lang.js'])
    assert.equal((await get(f)).status, 404, `${f} is only a part, and not sent on its own`);
});

test('privacy policy and terms are public, filled in, and describe only what this site uses', async t => {
  const { root } = await startSite(t, {
    SITE_OWNER: 'Ana <Example>',
    CONTACT_EMAIL: 'help@x.org',
    BASE_URL: 'https://debate.example.com/',
    GOOGLE_CLIENT_ID: 'id',
    GOOGLE_CLIENT_SECRET: 'secret',
  });
  const get = async u => {
    const r = await fetch(root + u);
    return { status: r.status, type: r.headers.get('content-type'), text: await r.text() };
  };
  const home = await get('/');
  assert.match(home.text, /href="\/privacy"/);
  assert.match(home.text, /href="\/terms"/);
  const version = require('../package.json').version; // the footer shows it, also in the privacy policy and terms
  assert.ok(
    home.text.includes(`data-a="${version}">Version number: ${version}</p></footer>`),
    'the version is the last line of the footer',
  );
  assert.doesNotMatch(home.text, /\{\{version\}\}/);
  const privacy = await get('/privacy'),
    terms = await get('/terms');
  for (const p of [privacy, terms]) {
    assert.equal(p.status, 200);
    assert.equal(p.type, 'text/html; charset=utf-8');
    assert.ok(p.text.includes(`Version number: ${version}</p></footer>`));
    assert.match(p.text, /\/made\/style\.css\?v=[0-9a-f]{8}"/);
    assert.match(p.text, /Ana &#60;Example&#62;/);
    assert.match(p.text, /mailto:help@x\.org/);
    assert.match(p.text, /debate\.example\.com/);
    assert.doesNotMatch(p.text, /\{\{|<!--if|<!--end/);
  }
  assert.match(privacy.text, /Continue with Google/);
  assert.match(privacy.text, /Limited Use/); // Google is on
  assert.doesNotMatch(privacy.text, /Debate Directory|Speech recordings|reset your password/); // these are off here
  for (const [p, title] of [
    [privacy, 'Политика приватности'],
    [terms, 'Услови коришћења'],
  ]) {
    // English, Serbian in Latin and in Cyrillic, made from the Latin text
    for (const l of ['en', 'sr-Latn', 'sr-Cyrl'])
      assert.equal(p.text.split(`<article class="in doc" lang="${l}">`).length, 2, l);
    assert.match(p.text, new RegExp(`<h1>${title}</h1>`));
    assert.doesNotMatch(p.text, /\[\[|\]\]/);
    assert.equal(p.text.match(/mailto:help@x\.org/g).length, p === privacy ? 9 : 6); // the address stays as written, also in Cyrillic
  }
  assert.match(privacy.text, /Пријава преко Google налога|преко Google налога/);
  assert.match(privacy.text, /Debate tracker на адреси/);
  assert.equal((await get('/privacy.html')).status, 404);
});
