'use strict';
// Teams of a coach and two speakers: who sees them, who changes what, and teams that coaches form themselves
const { sharedSite, ok, no } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

const site = sharedSite();

test('roles and teams', async () => {
  const admin = await site.admin();
  const [c1, c2] = await site.makeAll('coach', 'c1', 'c2'),
    [a, b, x] = await site.makeAll('speaker', 'aa', 'bb', 'xx');
  const team = (name, coach, s1, s2) =>
    admin('POST', '/admin/teams', { name, coach: coach.me.id, speaker1: s1.me.id, speaker2: s2.me.id });

  // Teams need one coach and two different speakers; people can be in several
  await no(team('Bad', a, b, x), 400);
  await no(team('Bad', c1, a, a), 400);
  await no(team('Bad', c1, a, c2), 400);
  const t1 = (await ok(team('One', c1, a, b))).id,
    t2 = (await ok(team('Two', c2, a, x))).id,
    t3 = (await ok(team('Three', c1, b, x))).id;
  assert.equal((await a('GET', '/me')).teams.length, 2);
  assert.equal((await c1('GET', '/me')).teams.length, 2);

  // Other teams stay hidden
  await no(b('GET', '/teams/' + t2), 404);
  await no(c1('GET', '/teams/' + t2), 404);
  await no(site.client()('GET', '/teams/' + t1), 401);

  // Only the team's coach and admins change the lists
  const deb = { kind: 'debate', link: 'youtu.be/abc', motion: 'THW', comment: '' };
  await no(a('POST', '/items', { ...deb, teams: [t1] }));
  await no(a('POST', '/skills', { name: 'S', teams: [t1] }));
  await no(c1('POST', '/items', { ...deb, teams: [t1, t2] }), 404);
  await no(c1('POST', '/items', { ...deb, link: 'example.com', teams: [t1] }), 400);
  await no(c1('POST', '/items', { kind: 'material', link: 'javascript:alert(1)', teams: [t1] }), 400);
  await ok(c1('POST', '/items', { ...deb, teams: [t1, t3] }));
  await ok(c1('POST', '/items', { kind: 'material', link: 'example.com', teams: [t1] }));
  await ok(c1('POST', '/skills', { name: 'Rebuttal', teams: [t1] }));
  let v = await ok(a('GET', '/teams/' + t1));
  assert.equal(v.coach.name, 'C1');
  assert.deepEqual(
    v.speakers.map(s => s.name),
    ['AA', 'BB'],
  );
  assert.equal(v.manage, false);
  const it = v.debates[0].id,
    sk = v.skills[0].id,
    done = (w, u) => w('PUT', `/items/${it}/done/${u.me.id}`, { date: '2026-01-02' }),
    lvl = (w, u) => w('PUT', `/skills/${sk}/levels/${u.me.id}`, { level: 3, note: 'n' });
  await no(a('PATCH', '/items/' + it, deb));
  await no(a('DELETE', '/items/' + it));
  await no(a('DELETE', '/skills/' + sk));
  await no(c2('DELETE', '/items/' + it), 404);

  // Checkboxes: own, or coach for either speaker. Levels: own, or admin
  await ok(done(a, a));
  await no(done(a, b));
  await ok(done(c1, b));
  await no(done(x, x), 404);
  await no(done(c1, x), 404);
  await ok(lvl(a, a));
  await no(lvl(a, b));
  await no(lvl(c1, a));
  await ok(lvl(admin, b));
  v = await ok(b('GET', '/teams/' + t1));
  assert.deepEqual(v.debates[0].done, { [a.me.id]: '2026-01-02', [b.me.id]: '2026-01-02' });
  assert.equal(v.skills[0].levels[a.me.id].level, 3);
  assert.deepEqual((await b('GET', '/teams/' + t3)).debates[0].done, {}, 'progress is separate in each team');

  // Control panel is for admins
  for (const c of [a, c1]) {
    await no(c('GET', '/admin'));
    await no(c('POST', '/admin/teams', {}));
    await no(c('POST', `/admin/users/${admin.me.id}/reset`));
  }
  await no(admin('DELETE', '/admin/users/' + a.me.id), 400);
  await no(admin('PATCH', '/admin/users/' + a.me.id, { name: 'A', email: 'aa@x.org', role: 'coach' }), 400);
  await no(admin('PATCH', '/admin/users/' + admin.me.id, { name: 'B', email: 'boss@x.org', role: 'coach' }), 400);

  // Requests from other sites are refused; a reset signs the person out; wrong passwords are limited
  await no(a('POST', '/logout', {}, { 'sec-fetch-site': 'cross-site' }));
  await no(a('POST', '/logout', {}, { 'Content-Type': 'text/plain' }));
  await ok(admin('POST', `/admin/users/${b.me.id}/reset`));
  await no(b('GET', '/me'), 401);
  const s = await Promise.all(
    Array.from({ length: 12 }, () => site.client()('POST', '/login', { email: 'aa@x.org', password: 'wrong' })),
  );
  assert.equal(s.filter(r => r.status === 429).length, 2);

  // Moving a speaker out removes access at once
  // Admins may name a speaker by email instead of choosing from the list; only speaker accounts count
  await no(
    admin('PATCH', '/admin/teams/' + t1, { name: 'One', coach: c2.me.id, speaker1: 'nobody@x.org', speaker2: b.me.id }),
    400,
  );
  await no(
    admin('PATCH', '/admin/teams/' + t1, { name: 'One', coach: c2.me.id, speaker1: c1.me.email, speaker2: b.me.id }),
    400,
  );
  await no(
    admin('PATCH', '/admin/teams/' + t1, { name: 'One', coach: c2.me.id, speaker1: 'not an email', speaker2: b.me.id }),
    400,
  );
  await ok(
    admin('PATCH', '/admin/teams/' + t1, {
      name: 'One',
      coach: c2.me.id,
      speaker1: x.me.email.toUpperCase(),
      speaker2: b.me.id,
    }),
  );
  assert.deepEqual(
    (await admin('GET', '/admin')).teams.find(t => t.id === t1).speakers.map(s => s.id),
    [x.me.id, b.me.id],
  );
  await ok(
    admin('PATCH', '/admin/teams/' + t1, { name: 'One', coach: c2.me.id, speaker1: x.me.id, speaker2: b.me.id }),
  );
  await no(a('GET', '/teams/' + t1), 404);
  await no(c1('DELETE', '/items/' + it), 404);
  await ok(c2('DELETE', '/items/' + it));
  await ok(admin('DELETE', '/admin/teams/' + t2));
  await ok(admin('DELETE', '/admin/users/' + a.me.id));
});

test('coaches form their own teams', async () => {
  const [nc, other] = await Promise.all(['nc', 'other'].map(n => site.signUp(n, 'coach'))),
    [p1, p2] = await Promise.all(['p1', 'p2', 'p3'].map(n => site.signUp(n, 'speaker')));
  const first = await site.signUp('first', 'coach');
  const form = (w, name, e1, e2) => w('POST', '/teams', { name, email1: e1 + '@x.org', email2: e2 + '@x.org' });
  await no(form(p1, 'T', 'p1', 'p2'));
  await no(form(nc, 'T', 'p1', 'nobody'), 400);
  await no(form(nc, 'T', 'p1', 'other'), 400);
  await no(form(nc, 'T', 'p1', 'p1'), 400);
  await ok(form(first, 'One', 'p1', 'p3'));
  const nt = (await ok(form(nc, 'One', 'P1', 'p2'))).id; // another coach may already use that name
  await no(form(nc, 'one', 'p1', 'p2'), 400);
  const v = await ok(p1('GET', '/teams/' + nt));
  assert.equal(v.coach.name, 'nc');
  assert.equal(v.speakers[1].email, undefined, 'speakers do not see emails');
  assert.equal((await ok(nc('GET', '/teams/' + nt))).speakers[1].email, 'p2@x.org');
  const change = w => w('PATCH', '/teams/' + nt, { name: 'New', email1: 'p1@x.org', email2: 'p3@x.org' });
  await no(change(p1));
  await no(change(other), 404);
  await ok(change(nc));
  await no(p2('GET', '/teams/' + nt), 404);
  await no(p1('DELETE', '/teams/' + nt));
  await no(other('DELETE', '/teams/' + nt), 404);
  await ok(nc('DELETE', '/teams/' + nt));
});
