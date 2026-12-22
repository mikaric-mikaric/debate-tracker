'use strict';
// Deleting your own account, and an admin giving a team to another coach
const test = require('node:test');
const assert = require('node:assert/strict');
const { sharedSite, ok, no } = require('./helpers');

const site = sharedSite();
const count = (sql, ...a) =>
  site
    .db()
    .prepare(sql)
    .get(...a).n;

test('deleting your own account, and giving a team to another coach', async () => {
  const admin = await site.admin();
  const [cara, dino, ana, ben, cvet] = await Promise.all([
    site.make('cara', 'coach', 'cara'),
    site.make('dino', 'coach', 'dino'),
    site.make('ana', 'speaker', 'ana'),
    site.make('ben', 'speaker', 'ben'),
    site.make('cvet', 'speaker', 'cvet'),
  ]);
  const team = async (name, coach, speakers) =>
    (await ok(admin('POST', '/admin/teams', { name, coach: coach.me.id, speakers: speakers.map(s => s.me.id) }))).id;
  const t1 = await team('One', cara, [ana, ben]),
    t2 = await team('Two', cara, [cvet]),
    t3 = await team('Three', dino, [ana]);
  // Cara's debate and file in team One, both shared on her page; a debate in team Two
  await ok(
    cara('POST', '/items', {
      teams: [t1],
      kind: 'debate',
      link: 'https://youtu.be/abcdefghijk',
      motion: 'THW v',
      share: 'public',
    }),
  );
  await ok(
    cara('POST', '/items', { teams: [t2], kind: 'debate', link: 'https://youtu.be/abcdefghijl', motion: 'THW w' }),
  );
  const f = await ok(
    cara('POST', '/ref-files?name=case.md', Buffer.from('# Case\n'), { 'Content-Type': 'application/octet-stream' }),
  );
  await ok(cara('POST', '/references', { file: f.id, teams: [t1], title: 'Case', share: 'public' }));
  await ok(ana('POST', `/teams/${t1}/plans`, { name: 'Open', start: '2027-03-01' }));
  // A file that Ana adds goes with her account; one that Ben adds stays
  const own = async (who, name) => {
    const file = await ok(
      who('POST', '/ref-files?name=' + name, Buffer.from('mine\n'), { 'Content-Type': 'application/octet-stream' }),
    );
    await ok(who('POST', '/references', { file: file.id, teams: [t1], title: name }));
    return file.id;
  };
  const [anas, bens] = [await own(ana, 'ana.txt'), await own(ben, 'ben.txt')];

  /* ---------- a speaker deletes their account ---------- */
  assert.equal((await no(ana('DELETE', '/me', { password: 'wrong-password-1' }), 400)).error, 'The password is wrong.');
  await no(ana('DELETE', '/me', {}), 400, 'no password');
  await ok(ana('DELETE', '/me', { password: ana.password }));
  await no(ana('GET', '/me'), 401, 'signed out');
  await no(site.client()('POST', '/login', { email: 'ana@x.org', password: ana.password }), 401, 'the account is gone');
  assert.equal(count('SELECT count(*) n FROM plans WHERE user_id = ?', ana.me.id), 0);
  assert.equal(count('SELECT count(*) n FROM ref_files WHERE id = ?', anas), 0, 'the file itself is gone at once');
  assert.deepEqual(
    (await ok(ben('GET', `/teams/${t1}/references`))).refs.map(r => r.title),
    ['ben.txt', 'Case'],
  );
  // Team Three had nobody else, so it went; team One goes on with Ben, and keeps its debate
  await no(admin('GET', '/teams/' + t3), 404);
  const one = await ok(ben('GET', '/teams/' + t1));
  assert.deepEqual(
    one.speakers.map(s => s.name),
    ['ben'],
  );
  assert.equal(one.debates.length, 1);

  /* ---------- the admin gives team One to Dino ---------- */
  const caraKey = (await ok(cara('GET', '/me'))).user.library;
  await no(cara('PATCH', '/admin/teams/' + t1, { name: 'One', coach: dino.me.id, speakers: [ben.me.id] }), 403);
  await ok(admin('PATCH', '/admin/teams/' + t1, { name: 'One', coach: dino.me.id, speakers: [ben.me.id, cvet.me.id] }));
  const moved = await ok(dino('GET', '/teams/' + t1));
  assert.equal(moved.coach.id, dino.me.id);
  assert.equal(moved.debates.length, 1, 'the debate stays with the team');
  assert.equal((await ok(dino('GET', `/teams/${t1}/references`))).refs.length, 2, 'and the files');
  await no(cara('GET', '/teams/' + t1), 404, 'the old coach no longer sees it');
  // What was shared moves to Dino's page, which gets its link now
  const dinoKey = (await ok(dino('GET', '/me'))).user.library;
  assert.ok(dinoKey);
  const page = await ok(site.client()('GET', '/public/library/' + dinoKey));
  assert.equal(page.debates.length + page.refs.length, 2);
  const old = await ok(site.client()('GET', '/public/library/' + caraKey));
  assert.equal(old.debates.length + old.refs.length, 0);

  /* ---------- a coach deletes their account ---------- */
  await ok(cara('DELETE', '/me', { password: cara.password }));
  await no(admin('GET', '/teams/' + t2), 404, 'her team goes');
  assert.equal(count('SELECT count(*) n FROM items WHERE team_id = ?', t2), 0);
  // Her pupil Cvet keeps the account; team One, now Dino's, keeps her file
  assert.equal((await ok(cvet('GET', '/me'))).teams.length, 1);
  assert.equal((await ok(dino('GET', `/teams/${t1}/references`))).refs.length, 2);
  assert.equal(count('SELECT count(*) n FROM ref_files WHERE id = ?', f.id), 1);

  /* ---------- an admin deletes a speaker who is in no team ---------- */
  await no(admin('DELETE', '/admin/users/' + ben.me.id), 400, 'still in a team');
  await ok(admin('PATCH', '/admin/teams/' + t1, { name: 'One', coach: dino.me.id, speakers: [cvet.me.id] }));
  const left = (await ok(cvet('GET', `/teams/${t1}/references`))).refs.find(r => r.by);
  assert.equal(left.by.name, 'ben', 'the file of a former speaker stays, with their name');
  await ok(admin('DELETE', '/admin/users/' + ben.me.id));
  assert.equal(count('SELECT count(*) n FROM ref_files WHERE id = ?', bens), 0);

  /* ---------- the last admin ---------- */
  const r = await no(admin('DELETE', '/me', { password: admin.password }), 400);
  assert.equal(r.error, 'You are the only admin. Make someone else an admin first.');
  assert.equal((await ok(admin('GET', '/me'))).user.id, admin.me.id);
  // With a second admin, it works
  await site.make('boss2', 'admin', 'boss2');
  await ok(admin('DELETE', '/me', { password: admin.password }));
});
