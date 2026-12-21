'use strict';
// Checks uploads, permissions and the queue with a stand-in for the speech model.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');

test('speeches', { skip: process.platform === 'win32' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-s-')),
    PORT = 6900 + (process.pid % 1000);
  // "Transcribes" by repeating the file; "bad" fails, "crash" stops, "slow" waits
  const fake = path.join(dir, 'python');
  fs.writeFileSync(
    fake,
    `#!${process.execPath}
const a = process.argv.slice(3); if (a[0] === '--check') process.exit(0);
const t = require('fs').readFileSync(a[0], 'utf8'), say = o => console.log(JSON.stringify(o));
if (t.startsWith('slow')) require('fs').writeFileSync(__dirname + '/pid', String(process.pid));
if (t === 'crash') process.exit(3); if (t === 'bad') { say({ error: 'This file could not be read as audio or video.' }); process.exit(0); }
say({ progress: 0.5 }); setTimeout(() => say({ text: t + ' [' + (a[1] || 'auto') + ']', language: a[1] || 'en', seconds: 60 }), t.startsWith('slow') ? 60000 : 50);
`,
    { mode: 0o755 },
  );
  const env = {
    ...process.env,
    PORT,
    HOST: '127.0.0.1',
    DATA_DIR: dir,
    BACKUP: 'off',
    DIRECTORY: 'off',
    TRANSCRIBE: 'on',
    TRANSCRIBE_PYTHON: fake,
  };
  const start = async () => {
    const s = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise(r => s.stdout.once('data', r));
    return s;
  };
  let server = await start();
  const join = async (name, role) => {
    let cookie = '';
    const c = async (method, url, body, type = 'application/json') => {
      const r = await fetch(`http://127.0.0.1:${PORT}/api${url}`, {
        method,
        headers: { 'Content-Type': type, cookie },
        body: type === 'application/json' ? body && JSON.stringify(body) : body,
      });
      cookie = r.headers.get('set-cookie')?.split(';')[0] || cookie;
      return { status: r.status, ...(await r.json()) };
    };
    await c('POST', '/signup', { name, email: name + '@x.org', role, password: 'long-password-1' });
    c.id = (await c('GET', '/me')).user.id;
    return c;
  };
  const wait = async f => {
    for (let i = 0; i < 100; i++) {
      const r = await f();
      if (r) return r;
      await new Promise(z => setTimeout(z, 50));
    }
    throw new Error('Nothing happened in time.');
  };
  try {
    const a = await join('a', 'speaker'),
      b = await join('b', 'speaker'),
      x = await join('x', 'speaker'),
      c = await join('c', 'coach');
    const team = (await c('POST', '/teams', { name: 'T', email1: 'a@x.org', email2: 'b@x.org' })).id,
      url = `/teams/${team}/speeches`;
    const list = async w => (await w('GET', url)).speeches,
      one = async id => (await list(c)).find(s => s.id === id),
      settled = id =>
        wait(async () => {
          const s = await one(id);
          return s && ['done', 'failed'].includes(s.status) && s;
        });
    await wait(async () => (await a('GET', url)).ready);
    const info = {
      tournament: 'Belgrade Open',
      tdate: '2026-03-01',
      round: '3',
      position: 'PM',
      result: '2',
      points: 77,
      motion: '',
      language: 'hr',
    };
    const create = async (w, v = {}) => (await w('POST', url, { ...info, ...v })).id,
      send = (w, id, body) => w('PUT', `/speeches/${id}/audio`, body, 'application/octet-stream');
    assert.equal((await c('POST', url, info)).status, 403, 'a coach uploads for a speaker, not for themselves');
    assert.equal((await x('POST', url, info)).status, 404);
    assert.equal((await b('POST', url, { ...info, user: a.id })).status, 403, 'not for the partner');
    assert.equal((await a('POST', url, { ...info, language: '--help' })).status, 400);
    // The details are checked: rounds 1 to 9 are placed 1st to 4th, other rounds are outrounds
    for (const bad of [
      { round: '10' },
      { round: 'qf' },
      { round: '', result: '1' },
      { round: '3', result: 'advanced' },
      { round: 'QF', result: '1' },
      { position: 'Prime Minister' },
      { points: 101 },
      { points: 49 },
      { points: 75.5 },
      { points: 'lots' },
      { tdate: '2026-02-30' },
    ])
      assert.equal((await a('POST', url, { ...info, ...bad })).status, 400, JSON.stringify(bad));
    for (const good of [
      { round: 'ESLQF', result: 'advanced', points: '' },
      { round: '', result: '', position: '', tournament: '', tdate: '' },
      { round: 'GF', result: 'eliminated', points: 100 },
    ]) {
      const n = await create(a, good);
      assert.ok(n, JSON.stringify(good));
      assert.equal((await a('DELETE', '/speeches/' + n)).status, 200);
    }
    const byCoach = await create(c, { user: a.id, self: 'not hers to write', coach: 'Slow down' });
    const sc = await c('GET', '/speeches/' + byCoach);
    assert.equal(sc.user, a.id);
    assert.equal(sc.self, '', 'the coach cannot write the self-study note');
    assert.equal(sc.coach, 'Slow down');
    assert.equal((await a('DELETE', '/speeches/' + byCoach)).status, 200);

    const id = await create(a);
    assert.equal((await send(b, id, 'stolen')).status, 403);
    assert.equal((await a('PUT', `/speeches/${id}/audio`, { x: 1 })).status, 403, 'wrong content type');
    assert.equal((await send(a, id, 'Dear judges')).status, 200);
    assert.equal((await send(a, id, 'again')).status, 400);
    const s = await settled(id);
    assert.equal(s.status, 'done');
    assert.equal(s.words, 3);
    assert.equal(s.seconds, 60);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'uploads')), [], 'the recording is deleted');
    assert.equal((await c('GET', '/speeches/' + id)).transcript, 'Dear judges [hr]');
    assert.equal((await x('GET', '/speeches/' + id)).status, 404);
    const details = {
      tournament: 'Belgrade Open',
      tdate: '2026-03-01',
      round: 'QF',
      position: 'OW',
      result: 'advanced',
      points: 80,
      motion: 'THW test',
    };
    // The partner reads but changes nothing; the coach changes the details and the feedback; the speaker changes the details, the note and the text
    for (const body of [{ details }, { self: 'x' }, { coach: 'x' }, { transcript: 'x' }])
      assert.equal((await b('PATCH', '/speeches/' + id, body)).status, 403, JSON.stringify(body));
    assert.equal((await c('PATCH', '/speeches/' + id, { details })).status, 200);
    assert.equal((await c('PATCH', '/speeches/' + id, { coach: 'Good weighing' })).status, 200);
    assert.equal((await c('PATCH', '/speeches/' + id, { self: 'x' })).status, 403);
    assert.equal((await c('PATCH', '/speeches/' + id, { transcript: 'x' })).status, 403);
    assert.equal((await a('PATCH', '/speeches/' + id, { coach: 'x' })).status, 403);
    assert.equal(
      (await a('PATCH', '/speeches/' + id, { details: { ...details, round: '4' } })).status,
      400,
      'advanced is not a result in round 4',
    );
    assert.equal((await a('PATCH', '/speeches/' + id, { self: 'Work on rebuttal', transcript: 'Fixed' })).status, 200);
    const seen = await b('GET', '/speeches/' + id);
    assert.deepEqual(
      [
        seen.transcript,
        seen.self,
        seen.coach,
        seen.round,
        seen.position,
        seen.result,
        seen.points,
        seen.tournament,
        seen.tdate,
        seen.motion,
      ],
      [
        'Fixed',
        'Work on rebuttal',
        'Good weighing',
        'QF',
        'OW',
        'advanced',
        80,
        'Belgrade Open',
        '2026-03-01',
        'THW test',
      ],
    );
    assert.deepEqual(seen.may, { read: true, details: false, self: false, coach: false, owner: false });
    // The list has the saved word count and each person's rights, but not the long texts
    const inList = (await list(b)).find(s => s.id === id);
    assert.equal(inList.words, 1);
    assert.deepEqual(inList.may, seen.may);
    assert.equal(inList.transcript, undefined);
    assert.equal(inList.self, undefined);
    assert.equal((await list(a)).find(s => s.id === id).may.owner, true);
    const change = { transcript: 'Fixed' };

    for (const [body, reason] of [
      ['bad', /could not be read/],
      ['crash', /unexpectedly/],
    ]) {
      const n = await create(a);
      await send(a, n, body);
      const r = await settled(n);
      assert.equal(r.status, 'failed');
      assert.match(r.error, reason);
    }
    const empty = await create(a);
    assert.equal((await send(a, empty, '')).status, 400);
    assert.equal(await one(empty), undefined);

    // One at a time, at most 5 waiting, and deleting stops a running one
    const slow = await create(a);
    await send(a, slow, 'slow');
    const next = await create(a, { language: '' });
    await send(a, next, 'Second');
    await wait(async () => (await one(slow)).progress === 0.5);
    assert.equal((await one(next)).status, 'queued');
    for (let i = 0; i < 3; i++) await create(a);
    assert.equal((await a('POST', url, info)).status, 400);
    assert.equal((await b('DELETE', '/speeches/' + slow)).status, 403);
    assert.equal((await c('DELETE', '/speeches/' + slow)).status, 403, 'only the speaker deletes');

    // After a restart, the unfinished transcription starts again and unfinished uploads are gone
    const stop = () =>
        new Promise(r => {
          server.once('exit', r);
          server.kill();
        }),
      pid = () => Number(fs.readFileSync(path.join(dir, 'pid'), 'utf8'));
    await stop();
    server = await start();
    await wait(async () => (await one(slow)).progress === 0.5);
    assert.equal((await list(c)).filter(s => s.status === 'uploading').length, 0);
    // The same when the transcriber is stopped a moment before the app, as Ctrl+C and systemd can do
    process.kill(pid(), 'SIGTERM');
    await new Promise(z => setTimeout(z, 150));
    await stop();
    server = await start();
    await wait(async () => (await one(slow)).progress === 0.5);
    assert.equal((await a('DELETE', '/speeches/' + slow)).status, 200);
    assert.equal((await settled(next)).status, 'done');
    assert.equal((await a('GET', '/speeches/' + next)).transcript, 'Second [auto]');
    const empty2 = () => wait(async () => !fs.readdirSync(path.join(dir, 'uploads')).length),
      stopped = () =>
        wait(async () => {
          try {
            process.kill(pid(), 0);
            return false;
          } catch {
            return true;
          }
        });
    await empty2();

    // Long transcripts can be edited, and their size has a limit
    const long = { ...change, transcript: 'љ '.repeat(95000).trim() };
    assert.equal((await a('PATCH', '/speeches/' + next, long)).status, 200);
    assert.equal((await a('PATCH', '/speeches/' + next, { ...long, transcript: 'a'.repeat(200001) })).status, 400);
    assert.equal((await a('PATCH', '/speeches/' + next, { ...long, transcript: 'a'.repeat(1600000) })).status, 413);

    // Speeches follow the speaker: a new partner and a new coach see all of them, and they survive changes to teams
    const c2 = await join('c2', 'coach'),
      mine = async w => (await w('GET', `/teams/${team}/speeches`)).speeches;
    const busy = async w => {
      const n = await create(w);
      assert.equal((await send(w, n, 'slow ' + n)).status, 200);
      return n;
    };
    const s1 = await busy(a);
    await wait(async () => (await one(s1))?.progress === 0.5);
    assert.equal((await c('PATCH', '/teams/' + team, { name: 'T', email1: 'x@x.org', email2: 'b@x.org' })).status, 200);
    assert.equal((await one(s1))?.status, undefined, 'a left the team, so her speeches are not in it');
    assert.equal((await a('GET', '/speeches/' + s1)).id, s1, 'a still has her speech');
    assert.equal((await b('GET', '/speeches/' + id)).status, 404, 'a former partner no longer reads');
    assert.equal((await c('GET', '/speeches/' + id)).status, 404, 'nor a former coach');
    const other = (await c2('POST', '/teams', { name: 'New', email1: 'a@x.org', email2: 'x@x.org' })).id,
      url3 = `/teams/${other}/speeches`;
    const hers = (await x('GET', url3)).speeches.map(s => s.id);
    assert.ok(hers.includes(id) && hers.includes(next) && hers.includes(s1), 'the new partner sees her older speeches');
    assert.equal((await x('GET', '/speeches/' + id)).self, 'Work on rebuttal');
    assert.equal((await c2('PATCH', '/speeches/' + id, { coach: 'From the new coach' })).status, 200);
    assert.equal((await c2('DELETE', '/teams/' + other)).status, 200);
    assert.equal((await a('GET', '/speeches/' + id)).coach, 'From the new coach', 'deleting a team keeps the speeches');
    await wait(async () => (await a('GET', '/speeches/' + s1)).progress === 0.5);
    assert.equal((await a('DELETE', '/speeches/' + s1)).status, 200);
    await stopped();
    await empty2();
    assert.equal((await c('PATCH', '/teams/' + team, { name: 'T', email1: 'a@x.org', email2: 'b@x.org' })).status, 200);
    assert.deepEqual((await mine(b)).map(s => s.id).includes(id), true, 'back in the team, she is seen again');

    // A speech whose recording never arrives does not take up a place for long
    await stop();
    env.UPLOAD_WAIT_MS = '300';
    server = await start();
    await wait(async () => (await a('GET', '/me')).status === 200);
    const url2 = `/teams/${(await c('POST', '/teams', { name: 'U', email1: 'a@x.org', email2: 'b@x.org' })).id}/speeches`;
    await wait(async () => (await a('GET', url2)).ready);
    for (let i = 0; i < 5; i++) assert.equal((await a('POST', url2, info)).status, 200);
    assert.equal((await a('POST', url2, info)).status, 400);
    await new Promise(z => setTimeout(z, 350));
    assert.equal((await a('POST', url2, info)).status, 200);
  } finally {
    server.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
