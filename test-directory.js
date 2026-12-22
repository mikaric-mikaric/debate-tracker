'use strict';
// Checks the Debate Directory lookup against a small made-up directory. Nothing is downloaded from the real site.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  http = require('node:http');

test('Debate Directory records', async () => {
  const rounds = tag =>
    [1, 2, 3, 4, 5].map(n => [
      n,
      'P',
      'R' + n,
      null,
      '',
      [{ t: `This house would test round ${n} of ${tag}`, tg: [tag] }],
    ]);
  const tournaments = [
    { i: 0, n: 'Late Open', d: '2025-05-01', rounds: rounds(0) },
    { i: 1, n: 'Early Open', d: '2024-01-01', rounds: rounds(1) },
  ];
  const career = (a, b) => [
    [0, '', [], [0, 1, 2, 3, 4].map(i => [i, a, 0, i ? 78 : 0, 1.5])],
    [1, '', [], [0, 1, 2, 3, 4].map(i => [i, b, 0, 75, 1.5])],
  ];
  const players = ['Zoë Đurić', 'Same Name', 'Same Name', 'Hidden One', 'Merged Old', 'Merged New'].map(n => [
    n,
    0.5,
    0.2,
    5000,
    0.5,
    0.2,
  ]);
  const data = {
    built: '2026-01-01',
    epoch: '2010-01-01',
    tournaments,
    players,
    aliases: { 5: ['nick name'] },
    moved: { 4: 5 },
    board: players.map(() => [2, 10, 76.4, 1.5, 0, 0, 0, 0, 'Uni', []]),
    tags: ['Art', 'Economics'],
  };
  const rest = {
    n_players: 6,
    careers: { 0: career(3, 1), 1: career(1, 1), 2: career(1, 1), 5: career(2, 2) },
    curves: {
      0: [
        [4000, 0.9, 0.2],
        [5000, 0.5, 0.2],
      ],
    },
  };

  const hits = [];
  let down = false,
    restDown = false,
    tag = '"1"',
    unchanged = 0;
  const site = http.createServer((q, r) => {
    hits.push(q.url);
    if (down || (restDown && q.url.startsWith('/rest'))) {
      r.statusCode = 500;
      return r.end();
    }
    if (q.headers['if-none-match'] === tag) {
      unchanged++;
      r.statusCode = 304;
      return r.end();
    }
    r.setHeader('etag', tag);
    r.end(JSON.stringify(q.url.startsWith('/data') ? data : rest));
  });
  await new Promise(r => site.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-d-')),
    PORT = 5900 + (process.pid % 1000);
  const env = {
    ...process.env,
    PORT,
    HOST: '127.0.0.1',
    DATA_DIR: dir,
    BACKUP: 'off',
    TRANSCRIBE: 'off',
    DIRECTORY: 'on',
    DIRECTORY_URL: `http://127.0.0.1:${site.address().port}`,
  };
  const server = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => server.stdout.once('data', r));

  const join = async (name, email, role) => {
    let cookie = '';
    const c = async (method, url, body) => {
      const r = await fetch(`http://127.0.0.1:${PORT}/api${url}`, {
        method,
        headers: { 'Content-Type': 'application/json', cookie },
        body: body && JSON.stringify(body),
      });
      cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie;
      return { status: r.status, ...(await r.json()) };
    };
    assert.equal((await c('POST', '/signup', { name, email, role, password: 'long-password-1' })).status, 200);
    c.id = (await c('GET', '/me')).user.id;
    return c;
  };
  try {
    const a = await join('zoe duric', 'a@x.org', 'speaker'),
      b = await join('Same Name', 'b@x.org', 'speaker'),
      c = await join('Coach', 'c@x.org', 'coach');
    const id = (await c('POST', '/teams', { name: 'T', email1: 'a@x.org', email2: 'b@x.org' })).id;
    const settled = async () => {
      for (let i = 0; i < 100; i++) {
        const r = (await c('GET', '/teams/' + id)).records;
        if (Object.values(r).every(x => x.status !== 'pending')) return r;
        await new Promise(z => setTimeout(z, 100));
      }
      throw new Error('The lookup did not finish.');
    };
    let r = await settled();
    const z = r[a.id];
    assert.equal(z.status, 'found');
    assert.equal(z.name, 'Zoë Đurić', 'accents do not matter');
    assert.equal(z.rating, 1360);
    assert.equal(z.peak, 1496);
    assert.equal(z.speaks, 76.4);
    assert.deepEqual(
      z.tours.map(t => [t.name, t.speaks]),
      [
        ['Early Open', 75],
        ['Late Open', 78],
      ],
      'oldest first, missing scores left out',
    );
    assert.deepEqual(z.motions, [
      { type: 'Art', rounds: 5, diff: 1 },
      { type: 'Economics', rounds: 5, diff: -1 },
    ]);
    assert.equal(r[b.id].status, 'many');
    assert.equal(r[b.id].people.length, 2);

    const put = (who, v) => who('PUT', `/users/${b.id}/directory`, v);
    assert.equal((await put(a, { choice: 'off' })).status, 403);
    assert.equal((await put(c, { choice: 'off' })).status, 403);
    assert.equal((await put(b, { value: 'https://evil.example/x' })).status, 400);
    const choose = async v => {
      assert.equal((await put(b, v)).status, 200);
      return (await settled())[b.id];
    };
    r = await choose({ value: r[b.id].people[1].url });
    assert.equal(r.id, 2);
    assert.equal(r.chosen, true);
    assert.equal((await choose({ value: 'https://debatedirectory.com/debaters/4/merged-old' })).name, 'Merged New');
    assert.equal((await choose({ value: 'Nick Name' })).id, 5);
    assert.equal((await choose({ value: 'Hidden One' })).status, 'none');
    assert.equal((await choose({ choice: 'off' })).status, 'off');
    assert.equal((await choose({ choice: 'auto' })).status, 'many');
    assert.deepEqual(hits, ['/data.bin', '/rest.bin'], 'downloaded once only');

    // Saved records stay the same until someone asks for an update
    const meta = path.join(dir, 'directory', 'meta.json'),
      later = () => fs.writeFileSync(meta, JSON.stringify({ ...JSON.parse(fs.readFileSync(meta)), checked: 1 }));
    const lookup = () =>
      new Promise(done =>
        spawn(process.execPath, ['directory.js'], { cwd: __dirname, env, stdio: 'ignore' }).on('exit', done),
      );
    later();
    data.board[0][2] = 79;
    tag = '"2"';
    assert.equal(await lookup(), 0);
    assert.equal(hits.length, 2, 'the site is not asked on its own');
    assert.equal((await settled())[a.id].speaks, 76.4);
    const update = who => who('POST', `/users/${a.id}/directory`),
      idle = async () => {
        for (let i = 0; i < 100; i++) {
          const x = (await settled())[a.id];
          if (x.update !== 'running') return x;
          await new Promise(z => setTimeout(z, 100));
        }
      };
    assert.equal((await update(b)).status, 403);
    assert.equal((await update(c)).status, 403);
    assert.equal((await update(a)).status, 200);
    let u = await idle();
    assert.equal(u.speaks, 79);
    assert.equal(u.update, '');
    assert.equal(hits.length, 4);
    assert.equal((await settled())[b.id].status, 'many', 'the other speaker is not touched');
    later();
    await update(a);
    await idle();
    assert.equal(hits.length, 6);
    assert.equal(unchanged, 2, 'unchanged files are not downloaded again');

    // A failed update keeps the saved record and says so
    later();
    down = true;
    data.board[0][2] = 60;
    await update(a);
    u = await idle();
    assert.equal(u.update, 'failed');
    assert.equal(u.speaks, 79);
    down = false;
    tag = '"3"';
    await update(a);
    u = await idle();
    assert.equal(u.update, '');
    assert.equal(u.speaks, 60);

    // If only one of the two files arrives, or the files look different, our copies stay as they were and still help new people
    const copy = n => fs.readFileSync(path.join(dir, 'directory', n + '.json'), 'utf8'),
      old = ['data', 'rest', 'meta'].map(copy);
    const unchangedCopies = () => {
      assert.deepEqual([copy('data'), copy('rest')], old.slice(0, 2));
      assert.deepEqual(fs.readdirSync(path.join(dir, 'directory')).sort(), ['data.json', 'meta.json', 'rest.json']);
    };
    later();
    restDown = true;
    tag = '"4"';
    data.board[0][2] = 50;
    await update(a);
    u = await idle();
    assert.equal(u.update, 'failed');
    assert.equal(u.speaks, 60);
    unchangedCopies();
    assert.equal((await put(b, { value: 'Nick Name' })).status, 200);
    assert.equal((await settled())[b.id].id, 5);
    restDown = false;
    const swap = rest.careers;
    rest.careers = Object.fromEntries(
      Object.entries(swap).map(([k, v]) => [k, v.map(e => ({ tournament: e[0], rounds: e[3] }))]),
    );
    await update(a);
    u = await idle();
    assert.equal(u.update, 'failed');
    assert.equal(u.speaks, 60);
    unchangedCopies();
    rest.careers = swap;
    rest.n_players = 7;
    await update(a);
    u = await idle();
    assert.equal(u.update, 'failed', 'files that do not belong together');
    unchangedCopies();
    rest.n_players = 6;
    await update(a);
    u = await idle();
    assert.equal(u.update, '');
    assert.equal(u.speaks, 50);

    /* ---------- motions from Debate Directory, for the Motions tab ---------- */
    let list;
    for (let i = 0; i < 100; i++) {
      list = await a('GET', `/teams/${id}/dd-motions`);
      if (list.state === 'ready') break;
      assert.equal(list.state, 'pending');
      await new Promise(z => setTimeout(z, 100));
    }
    assert.equal(list.state, 'ready', 'the motions were made');
    assert.equal(list.total, 10, 'five rounds at each of two tournaments');
    assert.deepEqual(list.types, ['Art', 'Economics']);
    assert.deepEqual(
      [list.motions[0].tournament, list.motions[0].date, list.motions[0].types],
      ['Late Open', '2025-05-01', ['Art']],
      'newest first',
    );
    assert.equal((await a('GET', `/teams/${id}/dd-motions?type=Economics`)).total, 5);
    assert.equal((await a('GET', `/teams/${id}/dd-motions?q=early`)).total, 5, 'the tournament is searched too');
    assert.equal((await a('GET', `/teams/${id}/dd-motions?q=nothing+like+this`)).total, 0);
    const other = await join('Outsider', 'o@x.org', 'speaker');
    assert.equal((await other('GET', `/teams/${id}/dd-motions`)).status, 404, 'only for people in the team');

    // Tough motion: Zoë does worse than expected in Economics
    const weak = await a('GET', `/teams/${id}/weak-types`);
    assert.deepEqual([weak.types, weak.categories, weak.why], [['Economics'], ['economics'], '']);
    for (let i = 0; i < 5; i++)
      assert.deepEqual((await a('GET', `/teams/${id}/dd-motions/pick?tough=1`)).motion.types, ['Economics']);
    assert.ok(
      (await c('GET', `/teams/${id}/weak-types`)).types.includes('Economics'),
      'the coach: the team on average',
    );
    assert.equal((await a('GET', `/teams/${id}/dd-motions/pick?q=nothing+like+this`)).motion, null);

    // Practised marks on these motions, by their text
    const text = list.motions[0].text,
      mark = (who, whom, date) => who('PUT', `/teams/${id}/motion-marks/${whom}`, { text, date });
    assert.equal((await mark(a, a.id, '2026-01-02')).status, 200);
    assert.equal((await mark(b, a.id, '2026-01-02')).status, 403, 'not for a teammate');
    assert.equal((await mark(c, b.id, '2026-01-03')).status, 200, 'the coach marks for a pupil');
    assert.equal((await mark(c, other.id, '2026-01-03')).status, 404, 'not someone outside the team');
    const marked = (await c('GET', `/teams/${id}/dd-motions`)).motions.find(m => m.text === text);
    assert.deepEqual(marked.practised, { [a.id]: '2026-01-02', [b.id]: '2026-01-03' });
    assert.equal((await mark(a, a.id, null)).status, 200);
    assert.deepEqual(
      (await a('GET', `/teams/${id}/dd-motions`)).motions.find(m => m.text === text).practised,
      { [b.id]: '2026-01-03' },
      'cleared; in a team, speakers see the marks of the others',
    );
  } finally {
    server.kill();
    site.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
