'use strict';
// The files in public/, and the pages made from them. Everything is read, put together and compressed once, when the app
// starts, and then sent from memory. Restart the app after changing a file.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const translations = require('../translations');
const { sha } = require('../util/secrets');
const { legalPage } = require('./legal');
const { accepts, hasCopy, weakTag, sendText } = require('./reply');
const VERSION = require('../../package.json').version; // shown in the footer

const PUBLIC = path.join(__dirname, '..', '..', 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};
const codeOf = content => sha(content).slice(0, 16);

/* ---------- reading public/ ---------- */
const source = new Map(); // address → contents. Only files of the kinds in TYPES are ever sent.
for (const name of fs.readdirSync(PUBLIC, { recursive: true }))
  if (TYPES[path.extname(name)])
    source.set('/' + name.split(path.sep).join('/'), fs.readFileSync(path.join(PUBLIC, name)));
const textOf = address => source.get(address).toString();

/* ---------- putting files together ----------
Files name each other with a code made from the contents, such as /theme.js?v=3f9a1c2b. A browser may then keep each one
for good: after an update the addresses are different, so an old copy is never used. */
const stamped = address => `${address}?v=${codeOf(source.get(address)).slice(0, 8)}`;

// style.css lists the files in css/ in order. They go to the browser as one file.
const joined = textOf('/style.css').replace(/^@import '(.*?)';$/gm, (_, file) => textOf(path.posix.join('/', file)));
source.set(
  '/style.css',
  Buffer.from(joined.replace(/url\(\/?([\w./-]+\.(?:woff2|webp|svg))\)/g, (_, file) => `url(${stamped('/' + file)})`)),
);
// lang.js gets the translations, which the server reads too (for emails)
source.set('/lang.js', Buffer.from(`const TRANSLATIONS = ${JSON.stringify(translations)};\n${textOf('/lang.js')}`));

// The modules in js/ import each other as './name.js' or '../folder/name.js'. All of them get one code, made from all of
// them together. A module that was loaded under two addresses would run twice, so there must be only one address for each.
const IMPORT = /(\bfrom\s*|\bimport\s*\(?\s*)'(\.{1,2}\/[\w./-]+\.js)'/g;
const modules = [...source.keys()].filter(a => a.startsWith('/js/')).sort();
const MODULES = codeOf(Buffer.concat(modules.map(a => source.get(a)))).slice(0, 8);
// The modules that a module needs, with the ones that those need. The page asks for all of them at once (modulepreload);
// otherwise the browser would find them one step at a time, waiting for the network at each step.
function needs(address, found = new Set()) {
  if (found.has(address)) return found;
  found.add(address);
  for (const [, , file] of textOf(address).matchAll(IMPORT)) needs(path.posix.join(address, '..', file), found);
  return found;
}
const START = '/js/main.js',
  preload = [...needs(START)].map(a => `<link rel="modulepreload" href="${a}?v=${MODULES}">`).join('\n');
for (const a of modules)
  source.set(a, Buffer.from(textOf(a).replace(IMPORT, (_, word, file) => `${word}'${file}?v=${MODULES}'`)));

const finished = html =>
  html
    .replace(/(src|href)="(\/[\w./-]+\.(?:js|css|svg))"/g, (whole, attribute, a) => {
      if (!source.has(a)) return whole;
      return `${attribute}="${modules.includes(a) ? `${a}?v=${MODULES}` : stamped(a)}"`;
    })
    .replaceAll('{{version}}', VERSION);
source.set('/index.html', Buffer.from(finished(textOf('/index.html').replace('<!--modules-->', preload))));
source.set('/', source.get('/index.html'));
for (const name of ['privacy', 'terms']) {
  source.set('/' + name, Buffer.from(finished(legalPage(textOf(`/${name}.html`)))));
  source.delete(`/${name}.html`);
}

/* ---------- sending ---------- */
const files = new Map();
for (const [address, body] of source) {
  const type = TYPES[path.extname(address)] || TYPES['.html'],
    text = /^text|svg/.test(type); // pictures and fonts are compressed already
  files.set(address, {
    type,
    body,
    contents: codeOf(body), // to see whether the browser has it
    // the code in its address
    code: modules.includes(address) ? MODULES : codeOf(body).slice(0, 8),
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
    'Cache-Control': search === 'v=' + file.code ? `public, max-age=${YEAR}, immutable` : 'no-cache',
    ETag: weakTag(file.contents),
    Vary: 'Accept-Encoding',
  };
  if (hasCopy(req, file.contents)) {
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
