'use strict';
// Speeches of people who are not signed in: uploading, the line, who may read and change them, sharing and comments, and
// what admins do with them. With a stand-in for the speech model.
const { startSite, tempDir, removeDir, until, ok, no } = require('./helpers');
const { transcriber } = require('./stand-ins/transcriber');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const dir = tempDir('guests');
test.after(() => removeDir(dir));
const windows = { skip: process.platform === 'win32' }; // the stand-in is a script with #!

async function start(t, env) {
  const site = await startSite(t, { ...transcriber(dir), ...env });
  await until(async () => (await site.client()('GET', '/guest/speeches')).ready, 'Transcription');
  return site;
}
const create = (who, more) => who('POST', '/guest/speeches', { language: '', ...more });
const send = (who, id, text) => who('PUT', `/guest/speeches/${id}/audio`, Buffer.from(text));
const add = async (who, text, more) => {
  const { id } = await ok(create(who, more));
  await ok(send(who, id, text));
  return id;
};
const listed = async (who, id) => (await ok(who('GET', '/guest/speeches'))).speeches.find(s => s.id === id);
// One speech. As it is, because ok() cannot read an answer that has a status of its own.
async function read(who, url) {
  const r = await who.raw(url);
  assert.equal(r.status, 200);
  return r.json();
}
const settled = (who, id) =>
  until(async () => {
    const s = await listed(who, id);
    return ['done', 'failed'].includes(s?.status) && s;
  }, 'The transcript');

test('a guest uploads, reads, corrects, shares and deletes a speech, and nobody else does', windows, async t => {
  const site = await start(t),
    guest = site.client(),
    other = site.client(),
    speaker = await site.signUp('ana', 'speaker'),
    coach = await site.signUp('cara', 'coach');
  assert.deepEqual((await ok(guest('GET', '/guest/speeches'))).speeches, []);
  assert.equal(guest.cookie(), '', 'no cookie before the first upload');
  await no(create(guest, { language: 'xx' }), 400);
  await no(create(guest, { name: 'x'.repeat(61) }), 400);

  const id = await add(guest, 'Hello there', { name: ' Mia ', title: 'THW test' });
  const s = await settled(guest, id);
  assert.deepEqual([s.name, s.title, s.status, s.words, s.seconds, s.key], ['Mia', 'THW test', 'done', 2, 60, null]);
  assert.equal(fs.existsSync(path.join(site.dir, 'uploads', String(id))), false, 'the recording is deleted');
  assert.equal((await read(guest, '/guest/speeches/' + id)).transcript, 'Hello there');

  // Someone without its cookie, or signed in, never gets to it
  other.use('guest=made-up');
  for (const who of [other, site.client(), speaker, coach]) {
    await no(who('GET', '/guest/speeches/' + id), 404);
    await no(who('PATCH', '/guest/speeches/' + id, { transcript: 'x' }), 404);
    await no(who('PUT', `/guest/speeches/${id}/share`, { on: true }), 404);
    await no(who('PUT', `/guest/speeches/${id}/audio`, Buffer.from('x')), 404);
    await no(who('DELETE', '/guest/speeches/' + id), 404);
    assert.deepEqual((await ok(who('GET', '/guest/speeches'))).speeches, []);
  }
  for (const who of [speaker, coach]) {
    await no(who('GET', '/speeches/' + id), 404);
    await no(who('DELETE', '/speeches/' + id), 404);
  }

  await ok(guest('PATCH', '/guest/speeches/' + id, { transcript: 'Hello there, judges' }));
  await no(guest('PATCH', '/guest/speeches/' + id, { transcript: '' }), 400);
  assert.equal((await listed(guest, id)).words, 3);

  // Sharing: anyone with the link reads and comments, signed in or not
  const { key } = await ok(guest('PUT', `/guest/speeches/${id}/share`, { on: true }));
  assert.equal((await ok(guest('PUT', `/guest/speeches/${id}/share`, { on: true }))).key, key, 'the link stays');
  const shared = await ok(other('GET', '/public/speeches/' + key));
  assert.deepEqual(
    [shared.speaker, shared.byGuest, shared.motion, shared.transcript, shared.guests, shared.team],
    ['Mia', true, 'THW test', 'Hello there, judges', true, false],
  );
  const say = (who, text, name) => ok(who('POST', `/public/speeches/${key}/comments`, { name, text }));
  await say(other, 'Nice', 'Pat');
  await say(speaker, 'Good');
  const { comments } = await read(guest, '/guest/speeches/' + id);
  assert.deepEqual(
    comments.map(c => [c.name, c.text, c.can]),
    [
      ['Pat', 'Nice', true],
      ['ana', 'Good', true],
    ],
  );
  await no(other('DELETE', `/guest/speeches/${id}/comments/${comments[0].id}`), 404);
  await no(speaker('DELETE', '/visitor-comments/' + comments[0].id), 404);
  await no(guest('DELETE', `/guest/speeches/${id}/comments/999`), 404);
  await ok(guest('DELETE', `/guest/speeches/${id}/comments/${comments[0].id}`));
  assert.equal((await read(guest, '/guest/speeches/' + id)).comments.length, 1);

  // Stopping ends the link, and sharing again makes another
  await ok(guest('PUT', `/guest/speeches/${id}/share`, { on: false }));
  await no(other('GET', '/public/speeches/' + key), 404);
  assert.notEqual((await ok(guest('PUT', `/guest/speeches/${id}/share`, { on: true }))).key, key);

  await ok(guest('DELETE', '/guest/speeches/' + id));
  await no(guest('GET', '/guest/speeches/' + id), 404);
  assert.equal(site.db().prepare('SELECT count(*) n FROM visitor_comments').get().n, 0);
});

test('three recordings of guests wait at most, and people with an account go first', windows, async t => {
  const site = await start(t),
    [a, b] = [site.client(), site.client()],
    coach = await site.signUp('cara', 'coach'),
    speaker = await site.signUp('ana', 'speaker');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'T', emails: ['ana@x.org'] }));
  const slow = await add(a, 'slow one');
  await until(async () => (await listed(a, slow)).status === 'running', 'The first one');
  const second = await add(a, 'second');
  assert.equal((await ok(b('GET', '/guest/speeches'))).full, false);
  const third = await add(b, 'third');
  assert.equal((await ok(b('GET', '/guest/speeches'))).full, true);
  assert.match((await no(create(b), 400)).error, /Try transcribing yours again later/);
  await no(guest404(site, third), 404);
  await no(a('PUT', `/guest/speeches/${second}/share`, { on: true }), 400, 'no transcript yet');

  // The limit is not for people with an account, and theirs is next although it came last
  const own = (await ok(speaker('POST', `/teams/${team}/speeches`, { language: '' }))).id;
  await ok(speaker('PUT', `/speeches/${own}/audio`, Buffer.from('slow, by a member')));
  await ok(a('DELETE', '/guest/speeches/' + slow)); // stops it
  await until(async () => (await read(speaker, '/speeches/' + own)).status === 'running', "The member's");
  assert.equal((await listed(a, second)).status, 'queued');
  await ok(create(b), 'there is room again');
  await ok(speaker('DELETE', '/speeches/' + own));
  assert.equal((await settled(a, second)).status, 'done');
});
const guest404 = (site, id) => site.client()('GET', '/guest/speeches/' + id);

test('admins see and delete the speeches of guests, and only they do', windows, async t => {
  const site = await start(t),
    admin = await site.admin(),
    speaker = await site.signUp('ana', 'speaker'),
    guest = site.client();
  const [first, second] = [await add(guest, 'čaša', { title: 'One' }), await add(guest, 'two')];
  await settled(guest, second);
  for (const [method, data] of [['GET'], ['DELETE', { before: '2026-01-01' }]]) {
    await no(speaker(method, '/admin/guest-speeches', data));
    await no(guest(method, '/admin/guest-speeches', data), 401);
  }
  const seen = await ok(admin('GET', '/admin/guest-speeches'));
  assert.deepEqual([seen.count, seen.size, seen.more], [2, 9, false], 'the size is in bytes');
  assert.deepEqual(
    seen.speeches.map(s => [s.id, s.title, s.shared]),
    [
      [second, '', false],
      [first, 'One', false],
    ],
  );
  assert.deepEqual(
    (await ok(admin('GET', '/admin/guest-speeches?before=' + second))).speeches.map(s => s.id),
    [first],
  );
  assert.equal((await read(admin, '/speeches/' + first)).transcript, 'čaša');
  site.db().prepare('UPDATE speeches SET uploaded = ? WHERE id = ?').run(new Date('2026-01-31T12:00').getTime(), first);
  await no(admin('DELETE', '/admin/guest-speeches', { before: 'x' }), 400);
  assert.equal((await ok(admin('DELETE', '/admin/guest-speeches', { before: '2026-01-31' }))).deleted, 0);
  assert.equal((await ok(admin('DELETE', '/admin/guest-speeches', { before: '2026-02-01' }))).deleted, 1);
  await ok(admin('DELETE', '/speeches/' + second));
  assert.deepEqual((await ok(guest('GET', '/guest/speeches'))).speeches, []);
});

test('deleting a speech cuts off its upload, so the limit also holds for recordings that arrive', windows, async t => {
  const site = await start(t),
    guest = site.client(),
    { id } = await ok(create(guest)),
    file = path.join(site.dir, 'uploads', String(id));
  // An upload that never ends
  const request = http.request(`${site.root}/api/guest/speeches/${id}/audio`, {
    method: 'PUT',
    headers: { cookie: guest.cookie(), origin: site.root, 'content-type': 'application/octet-stream' },
  });
  let cut = false;
  request.on('error', () => (cut = true)).on('close', () => (cut = true));
  t.after(() => request.destroy());
  request.write('the first part');
  await until(() => fs.existsSync(file) && fs.statSync(file).size > 0, 'The first part');
  await ok(guest('DELETE', '/guest/speeches/' + id));
  await until(() => cut, 'The end of the upload');
  await until(() => !fs.existsSync(file), 'Removing what had arrived');
});

test('a place in line is lost when no recording comes', windows, async t => {
  const site = await start(t, { GUEST_WAIT_MS: '300' }),
    [a, b] = [site.client(), site.client()];
  const late = [];
  for (let i = 0; i < 3; i++) late.push((await ok(create(a))).id);
  await no(create(b), 400);
  await until(async () => !(await ok(b('GET', '/guest/speeches'))).full, 'A place');
  await add(b, 'slow one');
  await add(b, 'two');
  await ok(send(a, late[0], 'late, but there is a place'));
  assert.match((await no(send(a, late[1], 'too late'), 400)).error, /Try transcribing yours again later/);
  assert.equal(await listed(a, late[1]), undefined);
});

test(
  'a slow upload that the app does not see yet keeps its place while the page says it is sending',
  windows,
  async t => {
    const site = await start(t, { GUEST_WAIT_MS: '600' }),
      [a, b] = [site.client(), site.client()],
      ids = [];
    for (let i = 0; i < 3; i++) ids.push((await ok(create(a))).id);
    const sign = (who, id) => who('PUT', `/guest/speeches/${id}/sending`);
    await no(sign(b, ids[0]), 404);
    for (const end = Date.now() + 1500; Date.now() < end; await new Promise(z => setTimeout(z, 100)))
      for (const id of ids) await ok(sign(a, id));
    assert.equal((await ok(b('GET', '/guest/speeches'))).full, true, 'long after 600 ms');
    await ok(send(a, ids[0], 'slow, it came late'));

    // Two pages go silent, others take the places, and a late sign does not take them back
    await until(async () => !(await ok(b('GET', '/guest/speeches'))).full, 'A place');
    await add(b, 'one');
    const last = (await ok(create(b))).id;
    await ok(sign(a, ids[1]));
    await ok(send(b, last, 'two'));
    await no(send(a, ids[1], 'too late'), 400);
  },
);
