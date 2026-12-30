'use strict';
// The control panel (people, roles, teams and groups, default skills, the order of the tabs, backups) and create-admin.js
const { sharedSite, ok, no } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

const site = sharedSite();
let admin, db;
const people = {}; // who the tests made so far; later tests use them too
const make = async (username, role) => (people[username] = await site.make(username, role));
const row = async email => (await ok(admin('GET', '/admin'))).users.find(u => u.email === email);

test('create-admin.js', async () => {
  let r = await site.createAdmin();
  assert.equal(r.code, 1);
  assert.match(r.err, /^Usage: node create-admin\.js <email> "Full name"/);
  assert.equal((await site.createAdmin('not-an-email')).code, 1);
  r = await site.createAdmin('Boss@x.org', ' Boss ');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Created admin "boss@x\.org"/);
  admin = site.boss = await site.signIn('boss', /Temporary password: (\S+)/.exec(r.out)[1]);
  assert.equal(admin.me.name, 'Boss');
  assert.equal(admin.me.role, 'admin');
  db = site.db();

  // Not for someone who already has another role
  await make('sam', 'speaker');
  r = await site.createAdmin('sam@x.org');
  assert.equal(r.code, 1);
  assert.match(r.err, /"sam@x\.org" already exists as a speaker/);
  assert.equal((await row('sam@x.org')).role, 'speaker');

  // Again for an admin: a new temporary password, signed out everywhere, Google disconnected
  db.prepare("UPDATE users SET google_sub = 'g-1' WHERE username = 'boss@x.org'").run();
  r = await site.createAdmin('boss@x.org');
  assert.match(r.out, /Password reset for admin "boss@x\.org"/);
  assert.match(r.out, /Google sign-in was disconnected/);
  await no(admin('GET', '/me'), 401, 'signed out');
  assert.equal(db.prepare("SELECT google_sub FROM users WHERE username = 'boss@x.org'").get().google_sub, null);
  r = await site.createAdmin('boss@x.org');
  assert.doesNotMatch(r.out, /Google/, 'only says so when it was connected');
  admin = site.boss = await site.signIn('boss', /Temporary password: (\S+)/.exec(r.out)[1]);
});

test('people in the control panel: names, emails, roles, resets and deleting', async () => {
  const coach = await make('coach', 'coach'),
    ana = await make('ana', 'speaker'),
    ben = await make('ben', 'speaker');
  await no(admin('POST', '/admin/users', { email: 'ANA@x.org', name: 'Again', role: 'speaker' }), 400);
  await no(admin('POST', '/admin/users', { email: 'new@x.org', name: 'New', role: 'owner' }), 400);
  await no(admin('POST', '/admin/users', { email: 'new@x.org', name: 'x'.repeat(101), role: 'coach' }), 400);
  await no(admin('POST', '/admin/users', { email: 'new@x.org', name: '', role: 'coach' }), 400);
  assert.equal(await row('new@x.org'), undefined, 'nothing was made by a refused request');
  const team = (await ok(coach('POST', '/teams', { name: 'Pair', emails: [ana.me.email, ben.me.email] }))).id;
  const user = u => '/admin/users/' + u.me.id,
    edit = (u, more) => admin('PATCH', user(u), { name: u.me.name, email: u.me.email, role: u.me.role, ...more });

  // The list shows each person's teams
  assert.deepEqual((await row('ana@x.org')).teams, ['Pair']);
  assert.deepEqual((await row('coach@x.org')).teams, ['Pair']);

  // A new name keeps the email confirmed; a new email needs confirming again, and is the one to sign in with
  db.prepare('UPDATE users SET verified = 1 WHERE id = ?').run(ben.me.id);
  await ok(edit(ben, { name: '  Benjamin ' }));
  let r = await row('ben@x.org');
  assert.equal(r.name, 'Benjamin');
  assert.equal(r.verified, true);
  await no(edit(ben, { email: 'ana@x.org' }), 400);
  await no(edit(ben, { email: 'not an email' }), 400);
  await ok(edit(ben, { name: 'Benjamin', email: 'Benny@X.org' }));
  r = await row('benny@x.org');
  assert.equal(r.verified, false);
  await no(site.client()('POST', '/login', { email: 'ben@x.org', password: ben.password }), 401);
  await ok(site.client()('POST', '/login', { email: 'benny@x.org', password: ben.password }));
  ben.me.email = 'benny@x.org';

  // A role changes only when the person's teams still make sense
  await no(edit(ana, { role: 'boss' }), 400);
  r = await no(edit(ana, { role: 'coach' }), 400);
  assert.equal(r.error, 'Replace this person in their teams first: Pair.');
  r = await no(edit(coach, { role: 'speaker' }), 400);
  assert.equal(r.error, 'Replace this person in their teams first: Pair.');
  assert.equal((await row('coach@x.org')).role, 'coach');
  await ok(edit(coach, { role: 'admin' }), 'an admin may coach a team');
  assert.equal((await ok(coach('GET', '/admin'))).teams.length, 1, 'and opens the control panel at once');
  await ok(edit(admin, { role: 'coach' }), 'no longer the only admin');
  await no(admin('GET', '/admin'));
  const boss = admin;
  admin = coach;
  await ok(edit(boss, { role: 'admin' }), 'and back');
  admin = boss;
  const sam = people.sam;
  await ok(edit(sam, { role: 'coach' }), 'a speaker without teams may become a coach');
  sam.me.role = 'coach';
  await ok(sam('POST', '/teams', { name: 'Solo', emails: [ana.me.email] }));
  for (const u of ['/admin/users/999999', '/admin/users/999999/reset'])
    await no(admin(u.endsWith('reset') ? 'POST' : 'DELETE', u), 404);
  await no(admin('PATCH', '/admin/users/999999', { name: 'X', email: 'x@x.org', role: 'coach' }), 404);

  // A reset: a new temporary password, signed out, the calendar link turned off
  const feed = (await ok(ana('POST', '/me/calendar'))).calendar,
    ics = () => fetch(`${site.root}/cal/${feed}.ics`).then(x => x.status);
  assert.equal(await ics(), 200);
  const temp = (await ok(admin('POST', user(ana) + '/reset'))).password;
  await no(ana('GET', '/me'), 401);
  assert.equal(await ics(), 404);
  await no(site.client()('POST', '/login', { email: 'ana@x.org', password: ana.password }), 401);
  const back = site.client();
  await ok(back('POST', '/login', { email: 'ana@x.org', password: temp }));
  r = await no(back('GET', '/teams/' + team));
  assert.equal(r.error, 'Choose a new password first.');
  assert.deepEqual((await ok(back('GET', '/me'))).teams, [], 'nothing else before the new password');

  // Deleting: not while they are in a team, never oneself; their unfinished speeches go with them
  r = await no(admin('DELETE', user(ana)), 400);
  assert.equal(r.error, 'Replace this person in their teams first: Pair, Solo.');
  await no(admin('DELETE', '/admin/users/' + admin.me.id), 400);
  await ok(sam('DELETE', '/teams/' + (await sam('GET', '/me')).teams[0].id));
  await ok(coach('DELETE', '/teams/' + team));
  db.prepare("INSERT INTO speeches (user_id, uploaded, status) VALUES (?, ?, 'queued')").run(ana.me.id, Date.now());
  await ok(admin('DELETE', user(ana)));
  assert.equal(await row('ana@x.org'), undefined);
  assert.equal(db.prepare('SELECT count(*) n FROM speeches WHERE user_id = ?').get(ana.me.id).n, 0);
  await no(back('GET', '/me'), 401);
  await no(admin('DELETE', user(ana)), 404);
});

test('teams of 1 to 5 and groups of 5 to 30 in the control panel', async () => {
  // The pupils only need accounts, so they are made at once and never sign in
  const coach = await make('trainer', 'coach');
  await Promise.all(
    Array.from({ length: 31 }, (_, i) =>
      ok(admin('POST', '/admin/users', { email: `p${i}@x.org`, name: 'P' + i, role: 'speaker' })),
    ),
  );
  const users = (await ok(admin('GET', '/admin'))).users,
    s = Array.from({ length: 31 }, (_, i) => ({ me: users.find(u => u.email === `p${i}@x.org`) }));
  const ids = (n, from = 0) => s.slice(from, from + n).map(x => x.me.id);
  const save = (body, id) =>
    admin(id ? 'PATCH' : 'POST', '/admin/teams' + (id ? '/' + id : ''), { coach: coach.me.id, ...body });
  const team = (await ok(save({ name: 'Solo', speakers: ids(1) }))).id;
  await ok(save({ name: 'Solo', speakers: ids(5) }, team));
  let r = await no(save({ name: 'Solo', speakers: ids(6) }, team), 400);
  assert.equal(r.error, 'A team has from 1 to 5 speakers.');
  r = await no(save({ name: 'Solo', speakers: [] }, team), 400);
  assert.equal(r.error, 'A team has from 1 to 5 speakers.');
  r = await no(save({ name: 'solo', speakers: ids(1) }), 400);
  assert.equal(r.error, 'This coach already has a team with that name.');
  r = await no(save({ name: 'Mixed', speakers: [s[0].me.id, people.sam.me.id] }), 400);
  assert.equal(r.error, 'Every pupil must have the speaker role.');
  r = await no(save({ name: 'Mixed', coach: s[0].me.id, speakers: ids(2) }), 400);
  assert.equal(r.error, 'The coach must have the coach or admin role.');

  // A group, named by ids and emails together; its kind stays when it is changed
  r = await no(save({ name: 'Class', kind: 'group', speakers: ids(4) }), 400);
  assert.equal(r.error, 'A group has from 5 to 30 students.');
  await no(save({ name: 'Class', kind: 'group', speakers: ids(31) }), 400);
  const group = (await ok(save({ name: 'Class', kind: 'group', speakers: [...ids(3), s[3].me.email, s[4].me.email] })))
    .id;
  await ok(save({ name: 'Class', kind: 'team', speakers: ids(30) }, group));
  r = await no(save({ name: 'Class', speakers: ids(4) }, group), 400);
  assert.equal(r.error, 'A group has from 5 to 30 students.', 'still a group');
  const list = (await ok(admin('GET', '/admin'))).teams;
  const g = list.find(t => t.id === group),
    t = list.find(x => x.id === team);
  assert.deepEqual([g.kind, g.size, t.kind, t.size], ['group', 30, 'team', 5]);
  assert.equal(g.speakers[0].email, 'p0@x.org', 'admins see the emails');
  assert.equal(g.coach.name, 'TRAINER');

  // A coach who types many emails without an account is slowed down
  const typist = await make('typist', 'coach');
  for (let i = 0; i < 30; i++)
    await no(typist('POST', '/teams', { name: 'T' + i, emails: ['nobody' + i + '@x.org'] }), 400);
  r = await no(typist('POST', '/teams', { name: 'T', emails: [s[0].me.email] }), 429);
  assert.match(r.error, /^Too many emails without an account/);

  // Default skills: at most 100
  for (let i = 0; i < 100; i++) await ok(admin('POST', '/admin/skills', { name: 'Skill ' + i }));
  r = await no(admin('POST', '/admin/skills', { name: 'One more' }), 400);
  assert.equal(r.error, 'There are too many default skills.');
  await no(admin('POST', '/admin/skills/1/move', { by: 0 }), 400);
});

test('default skills', async () => {
  for (const d of (await ok(admin('GET', '/admin'))).skills) await ok(admin('DELETE', '/admin/skills/' + d.id));
  const nc = await make('nc', 'coach'),
    p1 = await make('sp1', 'speaker'),
    p2 = await make('sp2', 'speaker');
  const form = (w, name, e1, e2) => w('POST', '/teams', { name, email1: e1 + '@x.org', email2: e2 + '@x.org' });
  // Only admins set them. A new team gets its own copy, in their order; later changes do not reach it.
  const defaults = async () => (await ok(admin('GET', '/admin'))).skills;
  const names = async id => (await ok(admin('GET', '/teams/' + id))).skills.map(k => k.name);
  for (const w of [nc, p1]) {
    await no(w('POST', '/admin/skills', { name: 'X' }));
    await no(w('GET', '/admin'));
  }
  assert.deepEqual(await defaults(), []);
  for (const name of ['Rebuttal', 'Weighing', 'Structure']) await ok(admin('POST', '/admin/skills', { name }));
  await no(admin('POST', '/admin/skills', { name: 'weighing' }), 400);
  await no(admin('POST', '/admin/skills', { name: '' }), 400);
  await no(admin('POST', '/admin/skills', { name: 'x'.repeat(201) }), 400);
  const [r, w, st] = await defaults();
  await ok(admin('POST', `/admin/skills/${st.id}/move`, { by: -1 }));
  await ok(admin('POST', `/admin/skills/${r.id}/move`, { by: -1 }), 'already first');
  await no(admin('POST', `/admin/skills/${r.id}/move`, { by: 2 }), 400);
  await no(admin('POST', '/admin/skills/999/move', { by: 1 }), 404);
  assert.deepEqual(
    (await defaults()).map(d => d.name),
    ['Rebuttal', 'Structure', 'Weighing'],
  );
  const fresh = (await ok(form(nc, 'Fresh', 'sp1', 'sp2'))).id;
  assert.deepEqual(await names(fresh), ['Rebuttal', 'Structure', 'Weighing'], "a coach's new team");
  await ok(admin('PATCH', '/admin/skills/' + w.id, { name: 'Weighing and impact' }));
  await no(admin('PATCH', '/admin/skills/' + w.id, { name: 'REBUTTAL' }), 400);
  await ok(admin('PATCH', '/admin/skills/' + w.id, { name: 'Weighing and impact' }), 'its own name again');
  await ok(admin('DELETE', '/admin/skills/' + r.id));
  await no(admin('DELETE', '/admin/skills/' + r.id), 404);
  assert.deepEqual(await names(fresh), ['Rebuttal', 'Structure', 'Weighing'], 'existing teams keep what they have');
  const byAdmin = (
    await ok(
      admin('POST', '/admin/teams', { name: 'Fresh 2', coach: nc.me.id, speaker1: p1.me.id, speaker2: p2.me.id }),
    )
  ).id;
  assert.deepEqual(
    await names(byAdmin),
    ['Structure', 'Weighing and impact'],
    "an admin's new team gets the current list",
  );
  await ok(nc('PATCH', '/teams/' + fresh, { name: 'Fresh 3', email1: 'sp1@x.org', email2: 'sp2@x.org' }));
  assert.equal((await names(fresh)).length, 3, 'editing a team adds nothing');
  await ok(nc('DELETE', '/skills/' + (await ok(nc('GET', '/teams/' + fresh))).skills[0].id));
  assert.equal((await names(fresh)).length, 2, 'the coach changes their own copy');
});

test('the admin sets the order of the tabs for everyone', async () => {
  const start = (await ok(site.client()('GET', '/config'))).tabs;
  assert.deepEqual(start, ['training', 'speeches', 'record', 'calendar', 'motions', 'references']);
  const order = ['training', 'motions', 'speeches', 'record', 'calendar', 'references'];
  assert.deepEqual((await ok(admin('PUT', '/admin/tabs', { tabs: order }))).tabs, order);
  assert.deepEqual((await ok(site.client()('GET', '/config'))).tabs, order);
  assert.deepEqual((await ok(admin('GET', '/admin'))).tabs, order);
  await no(admin('PUT', '/admin/tabs', { tabs: order.slice(1) }), 400, 'one missing');
  await no(admin('PUT', '/admin/tabs', { tabs: [...order.slice(1), 'timer'] }), 400, 'an unknown tab');
  await no(admin('PUT', '/admin/tabs', { tabs: 'timer' }), 400);
  const coach = await make('tabby', 'coach');
  await no(coach('PUT', '/admin/tabs', { tabs: order }), 403);
});

test('only admins make and download a backup', async () => {
  const [coach, speaker, visitor] = [people.trainer, people.sp1, site.client()];
  for (const [method, url] of [
    ['POST', '/admin/backup'],
    ['GET', '/admin/backup'],
    ['GET', '/admin/backup/file'],
  ]) {
    await no(coach(method, url));
    await no(speaker(method, url));
    await no(visitor(method, url), 401);
  }
  assert.equal((await ok(admin('GET', '/admin/backup'))).state, 'none', 'their tries started nothing');
  await no(admin('GET', '/admin/backup/file'), 404);
});

test('the order of the Training tab: for new teams only, or for every team at once', async () => {
  const admin = await site.admin(),
    coach = await make('sorter', 'coach');
  await make('sorted', 'speaker');
  const { id: old } = await ok(coach('POST', '/teams', { name: 'Old', emails: ['sorted@x.org'] }));
  const orderOf = async id => (await ok(coach('GET', '/teams/' + id))).sections;
  const start = ['due', 'homework', 'debates', 'materials', 'skills'],
    order = ['skills', 'due', 'materials', 'homework', 'debates'];
  assert.deepEqual(await orderOf(old), start);

  assert.deepEqual((await ok(admin('PUT', '/admin/sections', { sections: order, everyone: false }))).sections, order);
  assert.deepEqual((await ok(admin('GET', '/admin'))).sections, order);
  const { id: fresh } = await ok(coach('POST', '/teams', { name: 'New', emails: ['sorted@x.org'] }));
  assert.deepEqual([await orderOf(old), await orderOf(fresh)], [start, order]);

  await ok(admin('PUT', '/admin/sections', { sections: order, everyone: true }));
  assert.deepEqual(await orderOf(old), order);

  for (const body of [
    { sections: order.slice(1), everyone: true },
    { sections: [...order.slice(1), 'timer'], everyone: true },
    { sections: order },
    { sections: 'skills', everyone: false },
  ])
    await no(admin('PUT', '/admin/sections', body), 400);
  await no(coach('PUT', '/admin/sections', { sections: start, everyone: true }), 403);
  assert.deepEqual(await orderOf(old), order);
  await ok(admin('PUT', '/admin/sections', { sections: start, everyone: true }));
});
