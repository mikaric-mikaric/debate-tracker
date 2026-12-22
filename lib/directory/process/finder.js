'use strict';
// Finds speakers in the data files, and makes a competition record from what is there
const { DAY } = require('../../util/days');

const SITE = 'https://debatedirectory.com',
  MIN_ROUNDS = 5; // the same minimum the site uses for its motion table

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

module.exports = { finder };
