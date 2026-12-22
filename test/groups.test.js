'use strict';
// Teams of 1 to 5 speakers, and groups of 5 to 30 students
const test = require('node:test');
const assert = require('node:assert/strict');
const { sharedSite, ok, no } = require('./helpers');

const site = sharedSite();

test('teams of 1 to 5, and groups of 5 to 30', async () => {
  const admin = await site.admin();
  const coach = await site.make('coach', 'coach'),
    other = await site.make('other', 'coach'),
    s = [];
  s.push(...(await Promise.all(Array.from({ length: 32 }, (_, i) => site.signUp('s' + i, 'speaker'))))); // at once, to save time
  const ids = n => s.slice(0, n).map(x => x.me.id),
    emails = (n, from = 0) => s.slice(from, from + n).map(x => x.me.email);
  await ok(admin('POST', '/admin/skills', { name: 'Rebuttal' })); // every new team gets it, no group does

  /* ---------- teams ---------- */
  // Admins: 1 to 5 different speakers. The fields from version 1.22 still work.
  const lone = (await ok(admin('POST', '/admin/teams', { name: 'LD', coach: coach.me.id, speakers: ids(1) }))).id;
  await ok(admin('POST', '/admin/teams', { name: 'Five', coach: coach.me.id, speakers: ids(5) }));
  await ok(
    admin('POST', '/admin/teams', { name: 'Old', coach: coach.me.id, speaker1: s[0].me.id, speaker2: s[1].me.id }),
  );
  await no(admin('POST', '/admin/teams', { name: 'Six', coach: coach.me.id, speakers: ids(6) }), 400);
  await no(admin('POST', '/admin/teams', { name: 'None', coach: coach.me.id, speakers: [] }), 400);
  await no(
    admin('POST', '/admin/teams', { name: 'Twice', coach: coach.me.id, speakers: [s[0].me.id, s[0].me.id] }),
    400,
  );
  await no(admin('POST', '/admin/teams', { name: 'Coach', coach: coach.me.id, speakers: [other.me.id] }), 400);
  await no(admin('POST', '/admin/teams', { name: 'Kind', coach: coach.me.id, kind: 'club', speakers: ids(2) }), 400);
  const emailed = await ok(admin('POST', '/admin/teams', { name: 'Mails', coach: coach.me.id, speakers: emails(3) }));
  assert.equal((await admin('GET', '/teams/' + emailed.id)).speakers.length, 3);

  // Coaches: a list of emails, or the text of a box with one per line
  const three = (await ok(coach('POST', '/teams', { name: 'Three', emails: emails(3) }))).id;
  await ok(coach('POST', '/teams', { name: 'Typed', emails: emails(4).join('\n') }));
  await ok(coach('POST', '/teams', { name: 'Pair', email1: s[3].me.email, email2: s[4].me.email }));
  await no(coach('POST', '/teams', { name: 'Big', emails: emails(6) }), 400);
  await no(coach('POST', '/teams', { name: 'Twice', emails: [s[0].me.email, s[0].me.email.toUpperCase()] }), 400);
  await ok(coach('PATCH', '/teams/' + three, { name: 'Three', emails: emails(5) })); // a fourth and fifth join
  await no(coach('PATCH', '/teams/' + three, { name: 'Three', emails: emails(6) }), 400);

  let v = await ok(s[0]('GET', '/teams/' + three));
  assert.equal(v.kind, 'team');
  assert.equal(v.size, 5);
  assert.deepEqual(
    v.speakers.map(x => x.id),
    ids(5),
    'in a team, everyone sees everyone',
  );
  assert.equal(v.skills.length, 1, 'a team starts with the default skills');
  assert.equal((await ok(s[0]('GET', '/teams/' + lone))).speakers.length, 1);

  // Every speaker of a team ticks their own box and sets their own level; the coach ticks for anyone
  const deb = { kind: 'debate', link: 'youtu.be/abc', motion: 'THW ban homework', comment: '' };
  await ok(coach('POST', '/items', { ...deb, teams: [three] }));
  v = await coach('GET', '/teams/' + three);
  const item = v.debates[0].id,
    skill = v.skills[0].id;
  await ok(s[4]('PUT', `/items/${item}/done/${s[4].me.id}`, { date: '2026-01-02' }));
  await no(s[4]('PUT', `/items/${item}/done/${s[3].me.id}`, { date: '2026-01-02' }));
  await ok(coach('PUT', `/items/${item}/done/${s[3].me.id}`, { date: '2026-01-02' }));
  await ok(s[4]('PUT', `/skills/${skill}/levels/${s[4].me.id}`, { level: 7, note: '' }));
  v = await s[0]('GET', '/teams/' + three);
  assert.deepEqual(Object.keys(v.debates[0].done).map(Number).sort(), [s[3].me.id, s[4].me.id].sort());
  assert.equal(v.skills[0].levels[s[4].me.id].level, 7);

  // Planning for the team adds the tournament for every teammate
  await ok(s[0]('POST', `/teams/${three}/plans`, { name: 'Worlds', start: '2026-04-01', partner: true }));
  const cal = await ok(coach('GET', `/teams/${three}/calendar?from=2026-01-01&to=2026-04-30&tz=0`));
  assert.equal(cal.tours.length, 5, 'one plan for each of the five');
  assert.equal(cal.done.length, 2);

  // The coach's calendar link lists a due date until all five have ticked it off
  await ok(coach('PATCH', '/items/' + item, { ...deb, due: '2099-01-01' }));
  const feedDb = site.db();
  const link = (await ok(coach('POST', '/me/calendar'))).calendar;
  const feed = async () => (await fetch(`${site.root}/cal/${link}.ics`)).text();
  assert.match(await feed(), /THW ban homework/);
  for (const p of s.slice(0, 5)) await ok(coach('PUT', `/items/${item}/done/${p.me.id}`, { date: '2026-01-03' }));
  assert.doesNotMatch(await feed(), /THW ban homework/, 'gone once all five are done');

  // Teammates read each other's speeches
  const speech = feedDb.prepare(
    "INSERT INTO speeches (user_id, uploaded, status, transcript, words) VALUES (?, ?, 'done', 'Hello there', 2)",
  );
  const sp4 = Number(speech.run(s[4].me.id, Date.now()).lastInsertRowid);
  assert.equal((await s[0].raw('/speeches/' + sp4)).status, 200); // its own status field would hide the answer's

  /* ---------- groups ---------- */
  await no(coach('POST', '/teams', { name: 'Small', kind: 'group', emails: emails(4, 5) }), 400);
  await no(coach('POST', '/teams', { name: 'Huge', kind: 'group', emails: emails(31) }), 400);
  await ok(coach('POST', '/teams', { name: 'All', kind: 'group', emails: emails(30) }));
  const group = (await ok(coach('POST', '/teams', { name: 'Class', kind: 'group', emails: emails(6, 5) }))).id;
  await ok(admin('POST', '/admin/teams', { name: 'Admin group', kind: 'group', coach: coach.me.id, speakers: ids(5) }));
  const me = await coach('GET', '/me');
  assert.equal(me.teams.find(t => t.id === group).kind, 'group');

  // No skills in a group
  v = await ok(coach('GET', '/teams/' + group));
  assert.equal(v.kind, 'group');
  assert.deepEqual(v.skills, []);
  assert.equal(v.speakers.length, 6);
  await no(coach('POST', '/skills', { name: 'Style', teams: [group] }), 400);
  await no(coach('POST', '/skills', { name: 'Style', teams: [three, group] }), 400);

  // The same debates and materials for everyone, also in one go with a team. The kind never changes.
  await ok(coach('POST', '/items', { ...deb, motion: 'THW abolish zoos', teams: [group, lone] }));
  await ok(coach('POST', '/items', { kind: 'material', link: 'example.com/read', comment: 'Read', teams: [group] }));
  await ok(coach('PATCH', '/teams/' + group, { name: 'Class', kind: 'team', emails: emails(6, 5) }));
  v = await coach('GET', '/teams/' + group);
  assert.equal(v.kind, 'group');
  assert.equal(v.debates.length, 1);
  assert.equal(v.materials.length, 1);
  assert.equal((await coach('GET', '/teams/' + lone)).debates[0].motion, 'THW abolish zoos');
  const gd = v.debates[0].id;

  // A student sees only themselves: their own ticks, not the others'
  const [g1, g2] = [s[5], s[6]];
  await ok(g1('PUT', `/items/${gd}/done/${g1.me.id}`, { date: '2026-01-02' }));
  await ok(g2('PUT', `/items/${gd}/done/${g2.me.id}`, { date: '2026-01-02' }));
  await no(g1('PUT', `/items/${gd}/done/${g2.me.id}`, { date: '2026-01-02' }));
  v = await ok(g1('GET', '/teams/' + group));
  assert.deepEqual(
    v.speakers.map(x => x.id),
    [g1.me.id],
  );
  assert.equal(v.size, 6);
  assert.deepEqual(Object.keys(v.debates[0].done).map(Number), [g1.me.id]);
  assert.ok(!('email' in v.speakers[0]));
  assert.equal((await g1('GET', '/me')).teams.find(t => t.id === group).speakers.length, 1);
  v = await coach('GET', '/teams/' + group);
  assert.equal(Object.keys(v.debates[0].done).length, 2, 'the coach sees everyone');

  // Students in a group do not read each other's speeches, and do not see them in the list or calendar
  const sp6 = Number(speech.run(g2.me.id, Date.parse('2026-02-10T12:00:00Z')).lastInsertRowid);
  assert.equal((await g1.raw('/speeches/' + sp6)).status, 404);
  assert.equal((await coach.raw('/speeches/' + sp6)).status, 200);
  assert.ok(!(await ok(g1('GET', `/teams/${group}/speeches`))).speeches.some(x => x.id === sp6));
  assert.ok((await ok(coach('GET', `/teams/${group}/speeches`))).speeches.some(x => x.id === sp6));
  await ok(g2('POST', `/teams/${group}/plans`, { name: 'Novice cup', start: '2026-02-20', partner: true }));
  const gcal = await ok(g1('GET', `/teams/${group}/calendar?from=2026-02-01&to=2026-02-28&tz=0`));
  assert.equal(gcal.tours.length, 0, 'no plans of others, and the partner box does nothing in a group');
  assert.deepEqual(
    gcal.speakers.map(x => x.id),
    [g1.me.id],
  );
  assert.equal((await ok(coach('GET', `/teams/${group}/calendar?from=2026-02-01&to=2026-02-28&tz=0`))).tours.length, 1);

  // Deleting a group keeps its students and their speeches
  await ok(coach('DELETE', '/teams/' + group));
  assert.equal(feedDb.prepare('SELECT count(*) n FROM speeches WHERE id = ?').get(sp6).n, 1);
});
