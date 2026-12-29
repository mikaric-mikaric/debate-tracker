'use strict';
// Speech homework: who may set and tick it, how a speech ticks it, and where its due date shows
const { startSite, sharedSite, command, until, ok, no } = require('./helpers');
const { mailServer, via } = require('./stand-ins/mail-server');
const test = require('node:test');
const assert = require('node:assert/strict');

const site = sharedSite();
const day = (n = 0) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv');
// A speech uploaded without its recording still on the way counts once it is past 'uploading'
function spoke(db, user, motion, at = Date.now()) {
  db.prepare("INSERT INTO speeches (user_id, uploaded, status, motion) VALUES (?, ?, 'done', ?)").run(user, at, motion);
}

test('speech homework: permissions, ticking by speech and by hand, and groups', async () => {
  const coach = await site.signUp('coach', 'coach'),
    other = await site.signUp('other', 'coach'),
    ana = await site.signUp('ana', 'speaker'),
    bo = await site.signUp('bo', 'speaker'),
    out = await site.signUp('out', 'speaker');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'T', emails: [ana.me.email, bo.me.email] }));
  const url = `/teams/${team}/homework`,
    body = { motion: 'This house would ban zoos', comment: 'As PM', due: day(3), pupils: [ana.id] };
  await no(ana('POST', url, body));
  await no(other('POST', url, body), 404);
  await no(coach('POST', url, { ...body, pupils: [] }), 400);
  await no(coach('POST', url, { ...body, pupils: [out.id] }), 400);
  await no(coach('POST', url, { ...body, motion: '' }), 400);
  await no(coach('POST', url, { ...body, due: '2026-02-30' }), 400);
  const db = site.db();
  spoke(db, ana.id, body.motion, Date.now() - 60000); // before it was set
  await ok(coach('POST', url, body));

  const list = async w => (await ok(w('GET', '/teams/' + team))).homework;
  const one = async () => (await list(coach))[0];
  const { id } = await one();
  assert.deepEqual((await one()).pupils, [ana.id]);
  assert.deepEqual((await one()).spoken, {}, 'an older speech does not count');
  assert.equal((await list(bo)).length, 1, 'a partner sees it');

  const tick = (w, who, date) => w('PUT', `/homework/${id}/done/${who}`, { date });
  await no(tick(bo, ana.id, day()));
  await no(tick(bo, bo.id, day()), 404, 'it is not for bo');
  await no(tick(other, ana.id, day()), 404);
  // Cleared before any speech: a later speech still ticks it
  await ok(tick(ana, ana.id, null));
  spoke(db, ana.id, '  this house would BAN zoos ');
  assert.equal(Object.keys((await one()).spoken).length, 1, 'a speech on the motion, however it is typed');
  // Cleared after a speech: it stays cleared
  await ok(tick(coach, ana.id, null));
  assert.deepEqual([(await one()).spoken, (await one()).done], [{}, {}]);
  await ok(tick(ana, ana.id, day(-1)));
  assert.deepEqual((await one()).done, { [ana.id]: day(-1) });

  // Changing it keeps ticks of pupils who stay, and drops those of others
  await ok(coach('PATCH', '/homework/' + id, { ...body, pupils: [ana.id, bo.id] }));
  assert.deepEqual((await one()).done, { [ana.id]: day(-1) });
  await ok(coach('PATCH', '/homework/' + id, { ...body, pupils: [bo.id] }));
  assert.deepEqual([(await one()).pupils, (await one()).done], [[bo.id], {}]);
  await no(bo('PATCH', '/homework/' + id, body));
  await no(bo('DELETE', '/homework/' + id));
  await no(other('DELETE', '/homework/' + id), 404);
  await ok(coach('DELETE', '/homework/' + id));
  assert.deepEqual(await list(coach), []);

  // In a group each student sees only what is for them
  const five = [ana, bo, out];
  for (const n of ['d', 'e']) five.push(await site.signUp(n, 'speaker'));
  const { id: group } = await ok(
    coach('POST', '/teams', { name: 'G', kind: 'group', emails: five.map(p => p.me.email) }),
  );
  await ok(coach('POST', `/teams/${group}/homework`, { ...body, pupils: [ana.id, bo.id] }));
  const seen = async w => (await ok(w('GET', '/teams/' + group))).homework;
  assert.deepEqual((await seen(ana))[0].pupils, [ana.id]);
  assert.deepEqual(await seen(out), []);
  assert.deepEqual((await seen(coach))[0].pupils, [ana.id, bo.id]);
});

test('speech homework in the calendar, the calendar link and reminder emails', async t => {
  const m = await mailServer({ auth: 'PLAIN LOGIN' });
  t.after(m.close);
  const app = await startSite(t, via(m, { BASE_URL: 'https://debate.example.com/' }));
  const coach = await app.signUp('coach', 'coach'),
    ana = await app.signUp('ana', 'speaker'),
    bo = await app.signUp('bo', 'speaker');
  const db = app.db();
  db.exec('UPDATE users SET verified = 1');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'T', emails: [ana.me.email, bo.me.email] }));
  await ok(coach('POST', `/teams/${team}/homework`, { motion: 'THW test', due: day(1), pupils: [ana.id, bo.id] }));
  await ok(coach('POST', `/teams/${team}/homework`, { motion: 'THW later', due: day(20), pupils: [ana.id] }));

  const month = async w =>
    ok(w('GET', `/teams/${team}/calendar?from=${day(-10)}&to=${day(10)}&tz=${new Date().getTimezoneOffset()}`));
  assert.deepEqual(
    (await month(coach)).items.map(i => [i.kind, i.title, i.due]),
    [['speech', 'THW test', day(1)]],
  );
  spoke(db, bo.id, 'THW test');
  assert.deepEqual(
    (await month(coach)).done.map(d => [d.kind, d.user, d.date]),
    [['speech', bo.id, day()]],
  );

  const feed = async w => {
    const { calendar } = await ok(w('POST', '/me/calendar'));
    return (await (await fetch(`${app.root}/cal/${calendar}.ics`)).text()).replace(/\r\n /g, '');
  };
  assert.match(await feed(ana), /Speech homework: THW test[^]*Speech homework: THW later/);
  assert.doesNotMatch(await feed(bo), /Speech homework/, 'his is done, and the other is not for him');
  assert.match(await feed(coach), /Speech homework: THW test/);

  const before = m.inbox.length;
  const r = await command(app.env, 'remind.js');
  assert.equal(r.out.trim(), '1 reminder email sent.');
  await until(() => m.inbox.length > before, 'The reminder');
  const mail = m.inbox.at(-1);
  assert.equal(mail.to, ana.me.email);
  assert.match(mail.text, /Speech homework: THW test/);
  assert.doesNotMatch(mail.text, /THW later|undefined|null/);
  assert.equal((await command(app.env, 'remind.js')).out.trim(), '0 reminder emails sent.', 'once only');
});
