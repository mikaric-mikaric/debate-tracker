'use strict';
// The public data files of https://debatedirectory.com, which has no other way to read its data. They are kept in
// data/directory/, and the site is asked whether they changed, so an unchanged file is not downloaded again.
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { DATA_DIR, directory } = require('../../config');

const DIR = path.join(DATA_DIR, 'directory'),
  file = name => path.join(DIR, name + '.json'),
  fresh = name => file(name) + '.new';

// Downloads one file next to our copy, as .new. Gives its version, or undefined if our copy is current.
async function download(name, etag, query = '') {
  const headers = { 'User-Agent': 'debate-tracker (self-hosted team tool)' };
  if (etag && !query && fs.existsSync(file(name))) headers['If-None-Match'] = etag;
  const r = await fetch(`${directory.url}/${name}.bin${query}`, { headers, signal: AbortSignal.timeout(180000) });
  if (r.status === 304) return;
  if (!r.ok) throw new Error(`${name}.bin: the site answered ${r.status}`);
  await pipeline(r.body, fs.createWriteStream(fresh(name)));
  return r.headers.get('etag') || '';
}
const open = f => JSON.parse(fs.readFileSync(f, 'utf8')),
  read = name => open(file(name));
// What we know about our copies: their versions, and when the site was last asked
function readMeta() {
  fs.mkdirSync(DIR, { recursive: true });
  try {
    return read('meta');
  } catch {
    return {};
  }
}

/* ---------- checking them ---------- */
// Stops with a clear message if the files are not built the way finder.js expects, instead of showing wrong numbers.
// It looks at a sample and allows a few odd entries.
const num = (v, from, to) => v == null || (typeof v === 'number' && v >= from && v <= to),
  list = Array.isArray;
const most = (entries, ok) => {
  const some = entries.slice(0, 500);
  return some.filter(ok).length >= some.length * 0.9;
};
function check(D, R) {
  const must = (ok, what) => {
    if (!ok) throw new Error(`the site's files have a new format (${what}), so this app needs an update`);
  };
  must(
    list(D?.players) &&
      D.players.length &&
      most(D.players, p => list(p) && typeof p[0] === 'string' && num(p[1], -100, 100) && num(p[3], -1e5, 1e5)),
    'speakers',
  );
  must(
    list(D.tournaments) &&
      most(
        D.tournaments,
        t => typeof t?.n === 'string' && /^\d{4}-\d\d-\d\d/.test(t.d) && (t.rounds == null || list(t.rounds)),
      ),
    'tournaments',
  );
  must(
    list(D.board) && most(D.board.filter(Boolean), b => list(b) && num(b[2], 0, 1000) && num(b[3], 0, 100)),
    'averages',
  );
  must(list(D.tags) && most(D.tags, t => typeof t === 'string') && !isNaN(Date.parse(D.epoch)), 'motion types');
  if (!R) return;
  const careers = Object.values(R.careers || {}).filter(c => c?.length),
    curves = Object.values(R.curves || {}).filter(c => c?.length);
  must(
    careers.length &&
      most(
        careers,
        c =>
          list(c) &&
          c.every(
            e =>
              D.tournaments[e?.[0]] &&
              list(e[3]) &&
              e[3].every(r => list(r) && num(r[1], -100, 100) && num(r[3], 0, 1000) && num(r[4], -100, 100)),
          ),
      ),
    'results',
  );
  must(
    most(curves, c => list(c) && c.every(p => list(p) && num(p[0], -1e5, 1e5) && num(p[1], -100, 100))),
    'ratings',
  );
}
const apart = (D, R) => R?.n_players != null && R.n_players !== D.players.length;

// Both files are downloaded and checked before either replaces our copy, so the two always belong together
async function update(meta) {
  try {
    const tag = { data: await download('data', meta.data), rest: await download('rest', meta.rest) };
    const now = n => open(tag[n] === undefined ? file(n) : fresh(n)),
      D = now('data');
    check(D);
    let R = now('rest');
    if (apart(D, R)) {
      tag.rest = await download('rest', '', `?v=${encodeURIComponent(D.built)}-${D.players.length}`);
      R = now('rest');
    }
    if (apart(D, R)) throw new Error('the two data files do not belong together');
    check(D, R);
    fs.rmSync(file('meta'), { force: true }); // if this stops halfway, both are downloaded again next time
    for (const n of ['data', 'rest'])
      if (tag[n] !== undefined) {
        fs.renameSync(fresh(n), file(n));
        meta[n] = tag[n];
      }
    meta.checked = Date.now();
    meta.version = `${meta.data} ${meta.rest}`;
    fs.writeFileSync(file('meta'), JSON.stringify(meta));
    return [D, R];
  } finally {
    for (const n of ['data', 'rest']) fs.rmSync(fresh(n), { force: true });
  }
}
// Our own copies, without asking the site
function readBoth() {
  const files = [read('data'), read('rest')];
  check(...files);
  if (apart(...files)) throw new Error('the two data files do not belong together');
  return files;
}

module.exports = { file, read, readMeta, readBoth, update, check };
