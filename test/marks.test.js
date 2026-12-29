'use strict';
// "New" marks: what counts as new for the coach and for the speaker, and that opening a speech takes the mark off.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { startSite, ok, no } = require('./helpers');

// A finished speech, written straight into the database, as transcription would
function finished(dir, user, uploaded = Date.now()) {
  const db = new DatabaseSync(path.join(dir, 'tracker.db'));
  const { lastInsertRowid } = db
    .prepare("INSERT INTO speeches (user_id, uploaded, status, transcript) VALUES (?, ?, 'done', 'Text.')")
    .run(user, uploaded);
  db.close();
  return Number(lastInsertRowid);
}

test('new marks for the coach and the speaker', async t => {
  const site = await startSite(t);
  const coach = await site.signUp('coach', 'coach'),
    ana = await site.signUp('ana', 'speaker'),
    bo = await site.signUp('bo', 'speaker'),
    other = await site.signUp('other', 'coach');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'A', emails: [ana.me.email, bo.me.email] }));
  const anaId = ana.id;
  const speech = finished(site.dir, anaId);

  const fresh = async who => {
    const list = (await ok(who('GET', `/teams/${team}/speeches`))).speeches;
    const count = (await ok(who('GET', '/me'))).teams.find(x => x.id === team).fresh;
    return [list.find(s => s.id === speech).fresh, count];
  };
  assert.deepEqual(await fresh(coach), [true, 1], 'the coach has not opened it');
  assert.deepEqual(await fresh(ana), [false, 0], 'no feedback yet');
  assert.deepEqual(await fresh(bo), [false, 0], 'a partner gets no mark for it');

  await ok(coach('PUT', `/speeches/${speech}/seen`));
  assert.deepEqual(await fresh(coach), [false, 0]);

  await ok(coach('PATCH', `/speeches/${speech}`, { coach: 'Good.' }));
  assert.deepEqual(await fresh(ana), [true, 1], 'the coach wrote feedback');
  await ok(ana('PUT', `/speeches/${speech}/seen`));
  assert.deepEqual(await fresh(ana), [false, 0]);
  await new Promise(z => setTimeout(z, 5));
  await ok(bo('POST', `/speeches/${speech}/comments`, { text: 'Nice.', paragraph: null }));
  assert.deepEqual(await fresh(ana), [true, 1], 'a comment by a teammate counts');
  await ok(ana('PUT', `/speeches/${speech}/seen`));
  await new Promise(z => setTimeout(z, 5));
  await ok(ana('POST', `/speeches/${speech}/comments`, { text: 'Thanks.', paragraph: null }));
  assert.deepEqual(await fresh(ana), [false, 0], 'their own comment does not');

  await no(other('PUT', `/speeches/${speech}/seen`), 404);
});

test('what is older than the account is never new', async t => {
  const site = await startSite(t);
  const ana = await site.signUp('ana', 'speaker'),
    bo = await site.signUp('bo', 'speaker');
  const anaId = ana.id;
  const old = finished(site.dir, anaId, Date.now() - 100000);
  const coach = await site.signUp('coach', 'coach');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'A', emails: [ana.me.email, bo.me.email] }));
  const list = (await ok(coach('GET', `/teams/${team}/speeches`))).speeches;
  assert.equal(list.find(s => s.id === old).fresh, false);
  assert.equal((await ok(coach('GET', '/me'))).teams[0].fresh, 0);
});
