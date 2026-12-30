'use strict';
// Uploading speeches, who may see and change them, and the queue for transcription, with a stand-in for the speech model
const { startSite, tempDir, removeDir, until, ok, no } = require('./helpers');
const { transcriber } = require('./stand-ins/transcriber');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('speeches', { skip: process.platform === 'win32' }, async t => {
  const dir = tempDir('speech');
  t.after(() => removeDir(dir));
  const site = await startSite(t, transcriber(dir));
  const a = await site.signUp('a', 'speaker'),
    b = await site.signUp('b', 'speaker'),
    x = await site.signUp('x', 'speaker'),
    c = await site.signUp('c', 'coach');
  const team = (await c('POST', '/teams', { name: 'T', email1: 'a@x.org', email2: 'b@x.org' })).id,
    url = `/teams/${team}/speeches`;
  const list = async w => (await w('GET', url)).speeches,
    one = async id => (await list(c)).find(s => s.id === id),
    settled = id =>
      until(async () => {
        const s = await one(id);
        return s && ['done', 'failed'].includes(s.status) && s;
      });
  await until(async () => (await a('GET', url)).ready);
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
    send = (w, id, body) => w('PUT', `/speeches/${id}/audio`, Buffer.from(body));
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
  assert.equal(s.words, 2);
  assert.equal(fs.readFileSync(path.join(dir, 'language'), 'utf8'), 'hr', 'the language the person chose');
  const hints = fs.readFileSync(path.join(dir, 'hints'), 'utf8');
  assert.match(hints, /^a, b\. POI, pobijanje, /, 'the speaker, the partner and debate words in the language');
  assert.equal(s.seconds, 60);
  assert.deepEqual(fs.readdirSync(path.join(site.dir, 'uploads')), [], 'the recording is deleted');
  assert.equal((await c('GET', '/speeches/' + id)).transcript, 'Dear judges');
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
  // Speaker points are only for rounds 1 to 9
  assert.equal((await one(id)).points, null, 'none in an outround, also when they are sent');
  assert.equal((await a('PATCH', '/speeches/' + id, { details: { ...details, round: '4', result: '1' } })).status, 200);
  assert.equal((await one(id)).points, 80);
  assert.equal((await a('PATCH', '/speeches/' + id, { details })).status, 200);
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
      null,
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
  await until(async () => (await one(slow)).progress === 0.5);
  assert.equal((await one(next)).status, 'queued');
  for (let i = 0; i < 3; i++) await create(a);
  assert.equal((await a('POST', url, info)).status, 400);
  assert.equal((await b('DELETE', '/speeches/' + slow)).status, 403);
  assert.equal((await c('DELETE', '/speeches/' + slow)).status, 403, 'only the speaker deletes');

  // After a restart, the unfinished transcription starts again and unfinished uploads are gone
  const pid = () => Number(fs.readFileSync(path.join(dir, 'pid'), 'utf8'));
  await site.stop();
  await site.start();
  await until(async () => (await one(slow)).progress === 0.5);
  assert.equal((await list(c)).filter(s => s.status === 'uploading').length, 0);
  // The same when the transcriber is stopped a moment before the app, as Ctrl+C and systemd can do
  process.kill(pid(), 'SIGTERM');
  await new Promise(z => setTimeout(z, 150));
  await site.stop();
  await site.start();
  await until(async () => (await one(slow)).progress === 0.5);
  assert.equal((await a('DELETE', '/speeches/' + slow)).status, 200);
  assert.equal((await settled(next)).status, 'done');
  assert.equal((await a('GET', '/speeches/' + next)).transcript, 'Second');
  const empty2 = () => until(async () => !fs.readdirSync(path.join(site.dir, 'uploads')).length),
    stopped = () =>
      until(async () => {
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
  const c2 = await site.signUp('c2', 'coach'),
    mine = async w => (await w('GET', `/teams/${team}/speeches`)).speeches;
  const busy = async w => {
    const n = await create(w);
    assert.equal((await send(w, n, 'slow ' + n)).status, 200);
    return n;
  };
  const s1 = await busy(a);
  await until(async () => (await one(s1))?.progress === 0.5);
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
  await until(async () => (await a('GET', '/speeches/' + s1)).progress === 0.5);
  assert.equal((await a('DELETE', '/speeches/' + s1)).status, 200);
  await stopped();
  await empty2();
  assert.equal((await c('PATCH', '/teams/' + team, { name: 'T', email1: 'a@x.org', email2: 'b@x.org' })).status, 200);
  assert.deepEqual((await mine(b)).map(s => s.id).includes(id), true, 'back in the team, she is seen again');

  // A speech whose recording never arrives does not take up a place for long
  await site.stop();
  site.env.UPLOAD_WAIT_MS = '300';
  await site.start();
  await until(async () => (await a('GET', '/me')).status === 200);
  const url2 = `/teams/${(await c('POST', '/teams', { name: 'U', email1: 'a@x.org', email2: 'b@x.org' })).id}/speeches`;
  await until(async () => (await a('GET', url2)).ready);
  for (let i = 0; i < 5; i++) assert.equal((await a('POST', url2, info)).status, 200);
  assert.equal((await a('POST', url2, info)).status, 400);
  await new Promise(z => setTimeout(z, 350));
  assert.equal((await a('POST', url2, info)).status, 200);
});

test('downloading speeches: a speaker gets their own, a coach each pupil’s, with only what coaches wrote', async t => {
  const dir = tempDir('texts');
  t.after(() => removeDir(dir));
  const site = await startSite(t, transcriber(dir));
  const [ana, ben, other] = await Promise.all(['ana', 'ben', 'other'].map(n => site.signUp(n, 'speaker'))),
    [coach, stranger] = await Promise.all(['coach', 'stranger'].map(n => site.signUp(n, 'coach')));
  const team = (await ok(coach('POST', '/teams', { name: 'T', emails: ['ana@x.org', 'ben@x.org'] }))).id,
    texts = (w, who) => w('GET', `/teams/${team}/speeches/texts/${who.id}`);
  const { id } = await ok(
    ana('POST', `/teams/${team}/speeches`, { language: '', tournament: 'Open', round: '3', self: 'My secret' }),
  );
  await ok(ana('PUT', `/speeches/${id}/audio`, Buffer.from('First part.')));
  await until(async () => (await ok(texts(ana, ana))).speeches[0].transcript);
  const say = (w, text, paragraph) => ok(w('POST', `/speeches/${id}/comments`, { text, paragraph }));
  await say(coach, 'On the whole', null);
  await say(ben, 'From a teammate', 0);
  await say(ana, 'From herself', 0);
  await say(coach, 'On the start', 0);
  await ok(coach('PATCH', '/speeches/' + id, { coach: 'Well done' }));

  for (const who of [ana, coach, await site.admin()]) {
    const { speeches } = await ok(texts(who, ana));
    assert.equal(speeches.length, 1);
    const [s] = speeches;
    assert.deepEqual(
      [s.tournament, s.round, s.points, s.transcript, s.coach],
      ['Open', '3', null, 'First part.', 'Well done'],
    );
    assert.deepEqual(s.comments, [
      { quote: 'First part.', text: 'On the start' },
      { quote: '', text: 'On the whole' },
    ]);
    assert.ok(!JSON.stringify(s).includes('My secret'), 'the self-study note is not in it');
  }
  assert.deepEqual((await ok(texts(coach, ben))).speeches, []);
  await no(texts(ben, ana), 403, 'not a teammate’s');
  await no(texts(other, ana), 404);
  await no(texts(stranger, ana), 404);
  await no(texts(coach, other), 404, 'someone who is not in the team');
  await no(site.client()('GET', `/teams/${team}/speeches/texts/${ana.id}`), 401);
});

test('points that an outround got before version 1.39.1 are not shown anywhere, and stay in the database', async t => {
  const dir = tempDir('old-points');
  t.after(() => removeDir(dir));
  const site = await startSite(t, transcriber(dir));
  const ana = await site.signUp('ana', 'speaker'),
    coach = await site.signUp('coach', 'coach');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'T', emails: ['ana@x.org'] })),
    url = `/teams/${team}/speeches`;
  const { id } = await ok(ana('POST', url, { language: '', round: '3', points: 77 }));
  await ok(ana('PUT', `/speeches/${id}/audio`, Buffer.from('Hello.')));
  await until(async () => (await ok(ana('GET', url))).speeches[0].status === 'done');
  const { key } = await ok(ana('PUT', `/speeches/${id}/share`, { share: 'public' }));
  const shown = async () => [
    (await ok(ana('GET', url))).speeches[0].points,
    (await coach('GET', '/speeches/' + id)).points,
    (await ok(ana('GET', `${url}/texts/${ana.id}`))).speeches[0].points,
    (await ok(site.client()('GET', '/public/speeches/' + key))).points,
  ];
  assert.deepEqual(await shown(), [77, 77, 77, 77]);
  const db = site.db();
  db.prepare("UPDATE speeches SET round = 'QF' WHERE id = ?").run(id);
  assert.deepEqual(await shown(), [null, null, null, null]);
  assert.equal(db.prepare('SELECT points FROM speeches WHERE id = ?').get(id).points, 77);
});

test('the speech model is told the motion and its info slide', { skip: process.platform === 'win32' }, async t => {
  const dir = tempDir('hints');
  t.after(() => removeDir(dir));
  const site = await startSite(t, transcriber(dir));
  const a = await site.signUp('ana', 'speaker'),
    coach = await site.signUp('coach', 'coach');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'T', emails: [a.me.email] }));
  await ok(coach('POST', '/motions', { teams: [team], text: 'THW ban  zoos', info: 'A zoo keeps animals.' }));
  await until(async () => (await a('GET', `/teams/${team}/speeches`)).ready);
  const { id } = await ok(a('POST', `/teams/${team}/speeches`, { motion: 'thw ban zoos', language: 'de' }));
  await ok(a('PUT', `/speeches/${id}/audio`, Buffer.from('short')));
  await until(async () => (await a('GET', '/speeches/' + id)).transcript);
  // No list of debate words for German
  assert.equal(fs.readFileSync(path.join(dir, 'hints'), 'utf8'), 'thw ban zoos. ana. A zoo keeps animals.');
});

test(
  'a speech logged without a recording, and a recording added later',
  { skip: process.platform === 'win32' },
  async t => {
    const dir = tempDir('logged');
    t.after(() => removeDir(dir));
    const site = await startSite(t, transcriber(dir));
    const a = await site.signUp('ana', 'speaker'),
      b = await site.signUp('bo', 'speaker'),
      coach = await site.signUp('coach', 'coach');
    const { id: team } = await ok(coach('POST', '/teams', { name: 'T', emails: [a.me.email, b.me.email] })),
      url = `/teams/${team}/speeches`;
    await until(async () => (await a('GET', url)).ready);
    const log = (who, more) => who('POST', url, { recording: false, ...more });
    // Something has to be filled in
    await no(log(a, {}), 400);
    await no(log(a, { position: 'PM', points: 76, tdate: '2026-03-01' }), 400);
    await no(log(a, { coach: 'not hers to write' }), 400);
    for (const one of [{ motion: 'M' }, { tournament: 'T' }, { round: '1' }, { self: 'S' }]) await ok(log(a, one));
    await no(log(b, { motion: 'M', user: a.id }), 403);
    const { id } = await ok(log(coach, { user: a.id, coach: 'Well done' }));
    const seen = async () => (await a('GET', '/speeches/' + id)).status; // the speech's, not the answer's
    assert.equal(await seen(), 'done', 'it is not waiting for anything');

    const put = (who, body, language = 'en') =>
      who('PUT', `/speeches/${id}/audio?language=${language}`, Buffer.from(body));
    await no(put(b, 'partner'), 403);
    await no(put(a, 'x', 'klingon'), 400);
    // An interrupted upload leaves the speech as it was
    const { req } = a.open('PUT', `/speeches/${id}/audio?language=en`, { 'Content-Length': '100' });
    req.write('half');
    await new Promise(z => setTimeout(z, 100));
    req.destroy();
    await until(() => !fs.readdirSync(path.join(site.dir, 'uploads')).length, 'Removing the part that arrived');
    assert.equal(await seen(), 'done');
    // One that cannot be transcribed can be replaced
    await ok(put(a, 'bad'));
    await until(async () => (await seen()) === 'failed');
    await ok(put(a, 'Now with words', 'hr'));
    await until(async () => (await seen()) === 'done');
    const full = await a('GET', '/speeches/' + id);
    assert.deepEqual(
      [full.transcript, full.language, full.coach, full.error],
      ['Now with words', 'hr', 'Well done', ''],
    );
    await no(put(a, 'again'), 400);
  },
);

test('logging a speech works where transcription is off', async t => {
  const site = await startSite(t);
  const a = await site.signUp('ana', 'speaker'),
    coach = await site.signUp('coach', 'coach');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'T', emails: [a.me.email] }));
  const { id } = await ok(a('POST', `/teams/${team}/speeches`, { recording: false, round: '2' }));
  await no(a('PUT', `/speeches/${id}/audio?language=`, Buffer.from('x')), 400);
  assert.equal((await a('GET', '/speeches/' + id)).status, 'done');
});

test('a waiting recording says how many are before it', { skip: process.platform === 'win32' }, async t => {
  const dir = tempDir('line');
  t.after(() => removeDir(dir));
  const site = await startSite(t, transcriber(dir));
  const a = await site.signUp('ana', 'speaker'),
    coach = await site.signUp('coach', 'coach');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'T', emails: [a.me.email] })),
    url = `/teams/${team}/speeches`;
  await until(async () => (await a('GET', url)).ready);
  const add = async text => {
    const { id } = await ok(a('POST', url, { language: 'en' }));
    await ok(a('PUT', `/speeches/${id}/audio`, Buffer.from(text)));
    return id;
  };
  const ids = [await add('slow one'), await add('second'), await add('third')];
  const ahead = async () => {
    const list = (await a('GET', url)).speeches;
    return ids.map(id => list.find(s => s.id === id).ahead);
  };
  // The first is being transcribed, so it counts for those that wait
  assert.deepEqual(await ahead(), [undefined, 1, 2]);
  assert.equal((await a('GET', '/speeches/' + ids[2])).ahead, 2);
  await ok(a('DELETE', '/speeches/' + ids[0]));
});

test('a NUL character in a motion does not reach the speech model', { skip: process.platform === 'win32' }, async t => {
  const dir = tempDir('nul');
  t.after(() => removeDir(dir));
  const site = await startSite(t, transcriber(dir));
  const a = await site.signUp('ana', 'speaker'),
    coach = await site.signUp('coach', 'coach');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'T', emails: [a.me.email] }));
  await until(async () => (await a('GET', `/teams/${team}/speeches`)).ready);
  const { id } = await ok(a('POST', `/teams/${team}/speeches`, { motion: 'a\u0000b', language: 'de' }));
  await ok(a('PUT', `/speeches/${id}/audio`, Buffer.from('short')));
  await until(async () => (await a('GET', '/speeches/' + id)).transcript);
  // Node 22 already cuts a stored text at the NUL, Node 24 keeps it
  assert.match(fs.readFileSync(path.join(dir, 'hints'), 'utf8'), /^a( b)?\. ana$/);
});

test('recordings added at the same time count against the limit', { skip: process.platform === 'win32' }, async t => {
  const dir = tempDir('limit');
  t.after(() => removeDir(dir));
  const site = await startSite(t, transcriber(dir));
  const a = await site.signUp('ana', 'speaker'),
    coach = await site.signUp('coach', 'coach');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'T', emails: [a.me.email] })),
    url = `/teams/${team}/speeches`;
  await until(async () => (await a('GET', url)).ready);
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push((await ok(a('POST', url, { recording: false, round: '1' }))).id);
  // Five recordings on their way, none complete yet
  const open = ids.slice(0, 5).map(id => {
    const sent = a.open('PUT', `/speeches/${id}/audio?language=en`, { 'Content-Length': '100' });
    sent.req.write('half');
    return sent;
  });
  const uploads = path.join(site.dir, 'uploads');
  await until(() => fs.readdirSync(uploads).length === 5, 'The start of five uploads');
  await no(a('PUT', `/speeches/${ids[5]}/audio?language=en`, Buffer.from('one more')), 400);
  await no(a('POST', url, { language: 'en' }), 400);
  for (const { req } of open) req.destroy();
});
