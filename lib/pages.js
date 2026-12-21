'use strict';
// The files in public/, and the privacy policy and terms. All are read once, when the app starts.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { EMAIL } = require('../db');
const mail = require('../mail');
const Lang = require('../public/lang.js');
const { sha } = require('./common');
const { GOOGLE, googleOn } = require('./google');
const { directoryOn } = require('./records');

const PUB = path.join(__dirname, '..', 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};
const files = new Map(); // only these exact paths are served
const small = {
  // text files are compressed once, when the app starts
  br: b => zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_SIZE_HINT]: b.length } }),
  gzip: b => zlib.gzipSync(b, { level: 9 }),
};
for (const f of fs.readdirSync(PUB, { recursive: true })) {
  const type = TYPES[path.extname(f)];
  if (!type) continue;
  const body = fs.readFileSync(path.join(PUB, f)),
    text = /^text|svg/.test(type);
  files.set('/' + f.split(path.sep).join('/'), {
    type,
    body,
    tag: `W/"${sha(body).slice(0, 24)}"`,
    br: text && small.br(body),
    gzip: text && small.gzip(body),
  });
}
// Pages name their scripts and styles with a code from each file's contents, such as /theme.js?v=3f9a1c2b.
// After an update the addresses change, so no browser or cache in between can keep running an old copy.
const made = (type, body) => {
  const text = Buffer.from(body);
  return { type, body: text, tag: `W/"${sha(text).slice(0, 24)}"`, br: small.br(text), gzip: small.gzip(text) };
};
const entry = body => made(TYPES['.html'], body);
// The page's modules in /js/ import each other as './name.js'. Those imports get one code made from all the modules together,
// so after an update the browser loads them all again and never mixes old and new ones.
const modules = [...files.keys()].filter(f => /^\/js\/[\w-]+\.js$/.test(f)).sort();
const V = sha(Buffer.concat(modules.map(f => files.get(f).body))).slice(0, 8);
for (const f of modules)
  files.set(
    f,
    made(
      TYPES['.js'],
      files
        .get(f)
        .body.toString()
        .replace(/(\bfrom\s*|\bimport\s*\(\s*)'(\.\/[\w-]+\.js)'/g, (_, a, file) => `${a}'${file}?v=${V}'`),
    ),
  );
// The page names its first module with the same code that the modules use for each other. With any other address,
// the browser would count it as a different file and run it twice.
const stamp = html =>
  html.replace(/(src|href)="(\/[\w./-]+\.(?:js|css|svg))"/g, (m, attr, file) =>
    files.has(file) ? `${attr}="${file}?v=${modules.includes(file) ? V : sha(files.get(file).body).slice(0, 8)}"` : m,
  );
// The footer shows the version from package.json
const VERSION = require('../package.json').version;
files.set('/index.html', entry(stamp(files.get('/index.html').body.toString().replaceAll('{{version}}', VERSION))));
files.set('/', files.get('/index.html'));

// The privacy policy and terms are filled in from the settings, so they describe only what this site uses
const OWNER = (process.env.SITE_OWNER || '').trim(),
  CONTACT = (process.env.CONTACT_EMAIL || '').trim();
if (!OWNER || !EMAIL.test(CONTACT))
  console.error(
    'The privacy policy and terms need SITE_OWNER (who runs the site) and CONTACT_EMAIL (where people can reach you).',
  );
const uses = { google: googleOn, mail: mail.on, directory: directoryOn, speech: process.env.TRANSCRIBE !== 'off' };
const esc = v => v.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`),
  site = GOOGLE.base || mail.base;
for (const page of ['privacy', 'terms']) {
  let html = files.get(`/${page}.html`).body.toString();
  // The Cyrillic text is made from the Latin one, outside tags. [[Text]] and {{fields}} stay in Latin script.
  const latin = /<article [^>]*lang="sr-Latn">[^]*?<\/article>/.exec(html)?.[0];
  if (latin)
    html = html.replace(
      latin,
      () =>
        latin +
        '\n' +
        latin
          .replace('lang="sr-Latn"', 'lang="sr-Cyrl"')
          .replace(/(<[^>]*>)|([^<]+)/g, (_, tag, t) => tag || Lang.cyrillic(t.replace(/\{\{\w+\}\}/g, '[[$&]]'))),
    );
  html = html
    .replace(/\[\[|\]\]/g, '')
    .replace(/<!--if (\w+)-->([^]*?)<!--end-->/g, (_, k, part) => (uses[k] ? part : ''))
    .replaceAll('{{owner}}', esc(OWNER || 'the person who runs this site'))
    .replaceAll(
      '{{contact}}',
      EMAIL.test(CONTACT) ? `<a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a>` : "this site's admin",
    )
    .replaceAll('{{version}}', VERSION)
    .replaceAll(
      '{{site}}',
      site ? `<a href="${esc(site)}/">${esc(site.replace(/^https?:\/\//, ''))}</a>` : 'this site',
    );
  files.delete(`/${page}.html`);
  files.set('/' + page, entry(stamp(html)));
}

// Sends one of these files, compressed if the browser accepts it
function serve(req, res, url) {
  const f = files.get(url);
  if (!f || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    return res.end('Not found');
  }
  const headers = {
    'Cache-Control': url.startsWith('/fonts/') ? 'public, max-age=2592000' : 'no-cache',
    ETag: f.tag,
    Vary: 'Accept-Encoding',
  };
  if ((req.headers['if-none-match'] || '').includes(f.tag.slice(3, -1))) {
    res.writeHead(304, headers);
    return res.end();
  } // the browser already has this version
  const how = ['br', 'gzip'].find(
      k => f[k] && new RegExp(`\\b${k}\\b(?!\\s*;\\s*q=0(\\.0*)?\\s*(,|$))`).test(req.headers['accept-encoding'] || ''),
    ),
    sends = how ? f[how] : f.body;
  res.writeHead(200, {
    ...headers,
    'Content-Type': f.type,
    'Content-Length': sends.length,
    ...(how ? { 'Content-Encoding': how } : {}),
  });
  return res.end(req.method === 'HEAD' ? undefined : sends);
}

module.exports = { serve };
