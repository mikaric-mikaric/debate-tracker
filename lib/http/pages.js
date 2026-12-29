'use strict';
// The pages in html/ and the files in public/. Everything is read, put together and compressed once, when the app starts,
// and then sent from memory. Restart the app after changing a file.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const translations = require('../translations');
const { sha } = require('../util/secrets');
const { joinModules } = require('./join');
const { legalPage } = require('./legal');
const { accepts, hasCopy, weakTag, sendText } = require('./reply');
const VERSION = require('../../package.json').version; // shown in the footer

const PUBLIC = path.join(__dirname, '..', '..', 'public'),
  PAGES = path.join(__dirname, 'html');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};
const codeOf = content => sha(content).slice(0, 16);

/* ---------- reading public/ ---------- */
const source = new Map(); // address → contents. Only files of the kinds in TYPES are ever sent.
for (const name of fs.readdirSync(PUBLIC, { recursive: true }))
  if (TYPES[path.extname(name)])
    source.set('/' + name.split(path.sep).join('/'), fs.readFileSync(path.join(PUBLIC, name)));
const textOf = address => source.get(address).toString();

/* ---------- putting files together ----------
Some files are made here from several. They get an address in /made/, a folder that public/ does not have. Web servers in
front of the app, such as LiteSpeed or Passenger on cPanel, may send what they find in public/ without asking the app. They
would send the parts, and the page would not start. For the same reason the pages themselves are not in public/. */
const made = new Map(); // address of the main part, as the pages name it → address of the finished file
function make(address, text) {
  const finished = '/made/' + path.basename(address);
  source.delete(address);
  source.set(finished, Buffer.from(text));
  made.set(address, finished);
}
/* Files name each other with a code made from the contents, such as /theme.js?v=3f9a1c2b. A browser may then keep each one
for good: after an update the addresses are different, so an old copy is never used. */
const stamped = address => `${address}?v=${codeOf(source.get(address)).slice(0, 8)}`;

// style.css lists the files in css/, in order. They go to the browser as one file.
make(
  '/style.css',
  textOf('/style.css')
    .replace(/^@import '(.*?)';$/gm, (_, file) => textOf('/' + file))
    .replace(/url\((\/[\w./-]+)\)/g, (_, file) => `url(${stamped(file)})`),
);
// lang.js gets the translations, which the server reads too (for emails)
make('/lang.js', `const TRANSLATIONS = ${JSON.stringify(translations)};\n${textOf('/lang.js')}`);

// The modules in js/ go to the browser as one file too, and those of the privacy policy and the terms as a small one
for (const start of ['/js/main.js', '/js/legal.js'])
  make(
    start,
    joinModules(start, address => source.get(address)?.toString()),
  );
// The parts themselves are not sent
for (const address of source.keys()) if (/^\/(css|js)\//.test(address)) source.delete(address);

const finished = html =>
  html
    .replace(
      /(src|href)="(\/[\w./-]+\.(?:js|css|svg|webmanifest))"/g,
      (_, attribute, address) => `${attribute}="${stamped(made.get(address) || address)}"`,
    )
    .replaceAll('{{version}}', VERSION);
const page = name => fs.readFileSync(path.join(PAGES, name + '.html'), 'utf8');
source.set('/', Buffer.from(finished(page('index'))));
source.set('/index.html', source.get('/'));
for (const name of ['privacy', 'terms']) source.set('/' + name, Buffer.from(finished(legalPage(page(name)))));

/* ---------- sending ---------- */
const files = new Map();
for (const [address, body] of source) {
  const type = TYPES[path.extname(address)] || TYPES['.html'],
    text = /^text|svg|json/.test(type); // pictures and fonts are compressed already
  files.set(address, {
    type,
    body,
    code: codeOf(body), // to see whether the browser has it; the start of it is in its address
    br: text && zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length } }),
    gzip: text && zlib.gzipSync(body, { level: 9 }),
  });
}
const YEAR = 365 * 86400;

function servePage(req, res, address, search) {
  const file = files.get(address);
  if (!file || !['GET', 'HEAD'].includes(req.method)) return sendText(res, 404, 'Not found');
  const headers = {
    // With the current code in the address, the browser keeps it. Otherwise it asks each time whether it changed.
    'Cache-Control': search === 'v=' + file.code.slice(0, 8) ? `public, max-age=${YEAR}, immutable` : 'no-cache',
    ETag: weakTag(file.code),
    Vary: 'Accept-Encoding',
  };
  if (hasCopy(req, file.code)) {
    res.writeHead(304, headers);
    return res.end();
  }
  const how = ['br', 'gzip'].find(encoding => file[encoding] && accepts(req, encoding)),
    body = how ? file[how] : file.body;
  if (how) headers['Content-Encoding'] = how;
  res.writeHead(200, { ...headers, 'Content-Type': file.type, 'Content-Length': body.length });
  res.end(body);
}

module.exports = { servePage };
