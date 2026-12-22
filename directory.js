'use strict';
// Looks up speakers on https://debatedirectory.com. server.js starts this as a separate process, because the
// directory is large and the memory is freed again when this ends.
// It only does something for speakers who have no saved record yet, or who asked for an update.
// No names are sent out: the public data files are downloaded and searched here. They are kept, and the site is
// asked whether they changed, so an unchanged file is not downloaded again.
const fs = require('node:fs');
const path = require('node:path');
const { DATA_DIR, log, all, run, tx } = require('./db');

const SITE = 'https://debatedirectory.com',
  FROM = process.env.DIRECTORY_URL || SITE; // the address changes only in tests
const dir = path.join(DATA_DIR, 'directory'),
  file = n => path.join(dir, n + '.json');
const DAY = 864e5,
  CHECK_GAP = 10 * 60e3,
  MIN_ROUNDS = 5; // the same minimum the site uses for its motion table

const fresh = n => file(n) + '.new';
async function download(name, etag, query = '') {
  // into a .new file; gives its version, or undefined if our copy is current
  const headers = { 'User-Agent': 'debate-tracker (self-hosted team tool)' };
  if (etag && !query && fs.existsSync(file(name))) headers['If-None-Match'] = etag;
  const r = await fetch(`${FROM}/${name}.bin${query}`, { headers, signal: AbortSignal.timeout(180000) });
  if (r.status === 304) return;
  if (!r.ok) throw new Error(`${name}.bin: the site answered ${r.status}`);
  fs.writeFileSync(fresh(name), await r.text());
  return r.headers.get('etag') || '';
}
const open = f => JSON.parse(fs.readFileSync(f, 'utf8')),
  read = n => open(file(n));

// Stops with a clear message if the files are not built the way finder() expects, instead of showing wrong numbers.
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

// "Mikarić" and "Mikaric" count as the same name
const SPECIAL = { đ: 'd', ð: 'd', ł: 'l', ø: 'o', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i' };
const key = s =>
  String(s)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[đðłøßæœı]/g, c => SPECIAL[c])
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const slug = s =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
const scale = v => (v == null ? null : Math.round((v + 3.5) * 340)); // the site's rating scale
const round = (v, n) => (v == null ? null : +v.toFixed(n));

function finder(D, R) {
  const P = D.players,
    T = D.tournaments,
    careers = R.careers,
    curves = R.curves,
    names = new Map(),
    alts = new Map();
  const add = (m, k, i) => {
    if (!k) return;
    if (!m.has(k)) m.set(k, new Set());
    m.get(k).add(i);
  };
  P.forEach((p, i) => {
    if (careers[i]?.length) {
      add(names, key(p[0]), i);
      (D.aliases?.[i] || []).forEach(a => add(alts, key(a), i));
    }
  });
  const byName = n => [...(names.get(key(n)) || alts.get(key(n)) || [])];
  const day = d => new Date(Date.parse(D.epoch) + d * DAY).toISOString().slice(0, 10);
  const brief = i => ({
    id: i,
    name: P[i][0],
    institution: D.board[i]?.[8] || '',
    tournaments: D.board[i]?.[0] || 0,
    last: P[i][3] == null ? '' : day(P[i][3]),
    url: `${SITE}/debaters/${i}/${slug(P[i][0])}`,
  });

  function record(i) {
    const p = P[i],
      b = D.board[i] || [],
      per = new Map(),
      tours = [];
    let n0 = 0,
      s0 = 0;
    for (const e of careers[i]) {
      const t = T[e[0]];
      let sum = 0,
        n = 0;
      for (const r of e[3]) {
        const round = t.rounds?.[r[0]];
        if (!round) continue;
        if (r[3] > 0) {
          sum += r[3];
          n++;
        } // 0 means the score is missing
        if (round[1] !== 'P' || r[1] < 0 || r[1] > 3 || r[4] == null) continue;
        const diff = r[1] - r[4];
        n0++;
        s0 += diff; // points won minus points expected from the room
        for (const tag of new Set((round[5] || []).flatMap(m => m.tg || []))) {
          const a = per.get(tag) || { n: 0, sum: 0 };
          a.n++;
          a.sum += diff;
          per.set(tag, a);
        }
      }
      tours.push({ date: t.d, name: t.n, speaks: n ? round(sum / n, 2) : null, rounds: n });
    }
    const mean = n0 ? s0 / n0 : 0,
      curve = curves[i] || [],
      now = p[4] ?? p[1];
    return {
      status: 'found',
      ...brief(i),
      updated: D.built,
      speaks: round(b[2], 1),
      points: round(b[3], 2),
      rating: scale(now),
      peak: now == null && !curve.length ? null : scale(Math.max(now ?? -Infinity, ...curve.map(c => c[1]))),
      curve: curve.map(c => [day(c[0]), scale(c[1])]),
      tours: tours.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0)),
      motions: [...per]
        .filter(([, a]) => a.n >= MIN_ROUNDS)
        .map(([tag, a]) => ({ type: D.tags[tag], rounds: a.n, diff: round(a.sum / a.n - mean, 2) }))
        .sort((x, y) => y.diff - x.diff || y.rounds - x.rounds),
    };
  }
  // choice is empty (use the account name), "off", "name:..." or "id:<number>:<slug>"
  return (name, choice) => {
    if (choice === 'off') return { status: 'off' };
    let found;
    const m = /^id:(\d+):(.*)$/.exec(choice || '');
    if (m) {
      let i = +m[1];
      for (let k = 0; k < 8 && D.moved?.[i] != null; k++) i = D.moved[i]; // profiles the site has merged
      if (!P[i] || (i === +m[1] && m[2] && slug(P[i][0]) !== m[2])) {
        const same = P.flatMap((p, j) => (slug(p[0]) === m[2] && m[2] ? [j] : []));
        i = same.length === 1 ? same[0] : -1;
      }
      found = careers[i]?.length ? [i] : [];
    } else found = byName(choice?.startsWith('name:') ? choice.slice(5) : name);
    if (found.length === 1) return { ...record(found[0]), chosen: !!m };
    return found.length ? { status: 'many', people: found.slice(0, 10).map(brief) } : { status: 'none' };
  };
}

// The motions of every round on Debate Directory, for the Motions tab: written to motions.json, newest first.
// Each is [text, [motion type numbers], tournament, date, round]. The same motion at the same tournament is kept once.
const WEEK = 7 * DAY;
function motionsOf(D) {
  const out = [],
    seen = new Set();
  for (const t of D.tournaments) {
    if (!t?.rounds) continue;
    for (const r of t.rounds)
      for (const m of (Array.isArray(r?.[5]) && r[5]) || []) {
        const text = typeof m?.t === 'string' ? m.t.replace(/\s+/g, ' ').trim() : '';
        if (text.length < 8 || text.length > 1000) continue; // missing, or not a motion
        const k = text.toLowerCase() + '|' + t.n;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push([
          text,
          (m.tg || []).filter(n => typeof D.tags[n] === 'string'),
          t.n,
          t.d.slice(0, 10),
          String(r[2] ?? ''),
        ]);
      }
  }
  return out.sort((a, b) => (a[3] < b[3] ? 1 : a[3] > b[3] ? -1 : 0));
}
async function motions() {
  fs.mkdirSync(dir, { recursive: true });
  let meta = {};
  try {
    meta = read('meta');
  } catch {}
  let D;
  // The site's files are downloaded again at most once a week for this; an older copy is used if the site cannot be reached
  if (!(Date.now() - meta.checked < WEEK) || !fs.existsSync(file('data')))
    try {
      D = (await update(meta))[0];
    } catch (e) {
      if (!meta.version) throw e;
      log('Debate Directory motions: using the older copy:', e.message);
    }
  if (!D) {
    D = read('data');
    check(D);
  }
  const list = motionsOf(D),
    out = file('motions');
  fs.writeFileSync(out + '.new', JSON.stringify({ built: D.built, made: Date.now(), tags: D.tags, list }));
  fs.renameSync(out + '.new', out);
}

if (process.argv[2] === 'motions')
  motions().catch(e => {
    log('Debate Directory motions:', e.message);
    process.exit(1);
  });
else
  (async () => {
    const waiting = () =>
      all(
        "SELECT u.id, u.name, u.directory, r.user_id saved FROM users u LEFT JOIN directory_records r ON r.user_id = u.id WHERE u.role = 'speaker' AND (r.user_id IS NULL OR r.refresh = 1)",
      );
    if (!waiting().length) return;
    fs.mkdirSync(dir, { recursive: true });
    let meta = {};
    try {
      meta = read('meta');
    } catch {}
    let failed = null,
      files = null;
    if (!(Date.now() - meta.checked < CHECK_GAP)) {
      try {
        files = await update(meta);
      } catch (e) {
        failed = e;
        if (!meta.version) throw e;
      }
    }
    // If the update did not work, the older copy still helps new speakers, but it is not an update for the others
    const people = waiting().filter(u => !failed || !u.saved);
    if (people.length) {
      if (!files) {
        files = [read('data'), read('rest')];
        check(...files);
        if (apart(...files)) throw new Error('the two data files do not belong together');
      }
      const [D, R] = files;
      const find = finder(D, R),
        rows = people.map(u => [
          u,
          JSON.stringify({ ...find(u.name, u.directory), fetched: new Date(meta.checked).toISOString() }),
        ]);
      // Only save if the person has not changed their name or choice meanwhile
      tx(() =>
        rows.forEach(([u, j]) =>
          run(
            'INSERT OR REPLACE INTO directory_records (user_id, version, json) SELECT id, ?, ? FROM users WHERE id = ? AND name = ? AND directory IS ?',
            meta.version,
            j,
            u.id,
            u.name,
            u.directory,
          ),
        ),
      );
    }
    if (failed) throw failed;
  })().catch(e => {
    log('Debate Directory lookup:', e.message);
    process.exit(1);
  });
