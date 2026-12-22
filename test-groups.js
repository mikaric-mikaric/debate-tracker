'use strict';
// Teams of 1 to 5 speakers, groups of 5 to 30 students, and reference files that appear when the coach chose.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-groups-')),
  PORT = 10900 + (process.pid % 1000), // each test file has its own range, as they run at the same time
  base = `http://127.0.0.1:${PORT}/api`;
const env = {
  ...process.env,
  DATA_DIR: dir,
  BACKUP_DIR: path.join(dir, 'backups'),
  PORT,
  HOST: '127.0.0.1',
  NODE_NO_WARNINGS: '1',
  BACKUP: 'off',
  TRANSCRIBE: 'off',
  DIRECTORY: 'off',
};
let server;
test.before(async () => {
  server = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => server.stdout.once('data', r));
});
test.after(() => {
  server.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});

const client = () => {
  let cookie = '';
  const c = async (method, url, data, headers = {}) => {
    const r = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', cookie, ...headers },
      body: method === 'GET' ? undefined : Buffer.isBuffer(data) ? data : JSON.stringify(data || {}),
    });
    const k = r.headers.get('set-cookie');
    if (k) cookie = k.split(';')[0];
    if (!/json/.test(r.headers.get('content-type')))
      return { status: r.status, headers: r.headers, file: Buffer.from(await r.arrayBuffer()) };
    return { status: r.status, ...(await r.json()) };
  };
  c.raw = (url, headers = {}) => fetch(base + url, { headers: { cookie, ...headers } });
  // Sends a file in pieces, without saying its size first. The server may answer before the last piece and close the
  // connection; fetch would then fail, so this gives the answer as soon as it comes.
  c.stream = (url, pieces) =>
    new Promise((yes, no) => {
      const q = require('node:http').request(base + url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', cookie },
      });
      let answered = false;
      q.on('response', r => {
        answered = true;
        let b = '';
        r.on('data', d => (b += d)).on('end', () => yes({ status: r.statusCode, ...JSON.parse(b) }));
      });
      q.on('error', e => answered || no(e));
      (async () => {
        for (const p of pieces) if (!answered && !q.write(p)) await new Promise(z => q.once('drain', z));
        q.end();
      })().catch(() => {});
    });
  return c;
};
async function signIn(username, temp) {
  const c = client(),
    next = 'long-password-' + username;
  assert.equal((await c('POST', '/login', { email: username + '@x.org', password: temp })).status, 200);
  assert.equal((await c('POST', '/password', { current: temp, next })).status, 200);
  c.me = (await c('GET', '/me')).user;
  return c;
}
// The optional last argument says what is being checked; a failure shows it with the server's answer
const why = (...a) => a.filter(Boolean).join(': ');
const ok = async (p, what) => {
    const r = await p;
    assert.equal(r.status, 200, why(what, r.error));
    return r;
  },
  no = async (p, s = 403, what) => {
    const r = await p;
    assert.equal(r.status, s, why(what, r.error));
    return r;
  };

test('teams of 1 to 5, groups of 5 to 30, and reference files', async () => {
  const out = execFileSync(process.execPath, ['create-admin.js', 'boss@x.org', 'Boss'], { cwd: __dirname, env });
  const admin = await signIn('boss', /password: (\S+)/.exec(out.toString())[1]);
  const make = async (username, role) => {
    const r = await admin('POST', '/admin/users', { email: username + '@x.org', name: username.toUpperCase(), role });
    assert.equal(r.status, 200, r.error);
    return signIn(username, r.password);
  };
  const coach = await make('coach', 'coach'),
    other = await make('other', 'coach'),
    s = [];
  s.push(...(await Promise.all(Array.from({ length: 32 }, (_, i) => make('s' + i, 'speaker'))))); // at once, to save time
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
  const feedDb = new DatabaseSync(path.join(dir, 'tracker.db'));
  feedDb.exec('PRAGMA busy_timeout = 5000');
  const link = (await ok(coach('POST', '/me/calendar'))).calendar;
  const feed = async () => (await fetch(`http://127.0.0.1:${PORT}/cal/${link}.ics`)).text();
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

  /* ---------- reference files ---------- */
  const upload = (w, name, data) =>
    w('POST', '/ref-files?name=' + encodeURIComponent(name), Buffer.from(data), {
      'Content-Type': 'application/octet-stream',
    });
  await ok(upload(s[0], 'notes.txt', 'hi'), 'speakers upload files too');
  await no(upload(coach, 'virus.exe', 'MZ'), 400);
  await no(upload(coach, 'fake.pdf', 'not a pdf'), 400);
  await no(upload(coach, 'empty.txt', ''), 400);
  await no(upload(coach, 'bad.txt', Buffer.from([0xff, 0xfe, 0x00, 0x41])), 400);
  const piece = Buffer.alloc(1024 * 1024, 'a'),
    big = await no(coach.stream('/ref-files?name=big.txt', [...Array(20).fill(piece), Buffer.from('a')]), 413);
  assert.equal(big.error, 'This file is larger than 20 MB.');
  await no(upload(coach, 'x'.repeat(197) + '.txt', 'long name'), 400);
  await no(upload(coach, '', 'no name'), 400);
  await no(upload(coach, 'notes', 'no type'), 400);
  await no(upload(coach, 'readme.md.exe', 'MZ'), 400);
  const pdf = await ok(upload(coach, 'Case file.pdf', '%PDF-1.4\n1 0 obj << >> endobj\n%%EOF\n'));
  const md = await ok(upload(coach, 'Guide čćž.md', '# Guide\n\nSome **bold** words.\n'));
  const txt = await ok(upload(coach, '../../etc/notes.TXT', 'Plain notes\n'));
  assert.equal(txt.name, 'notes.TXT', 'only the name, never a folder');
  assert.equal(txt.type, 'txt');

  const add = (w, body) => w('POST', '/references', body);
  const list = async (w, t = group) => (await ok(w('GET', `/teams/${t}/references`))).refs;
  const hour = 3600e3;
  await no(add(other, { file: pdf.id, teams: [group] }), 404);
  await no(add(coach, { file: pdf.id, teams: [group, three], item: gd }), 400);
  await no(add(coach, { file: pdf.id, teams: [three], item: gd }), 400); // the item is in another team
  await no(add(coach, { file: pdf.id, teams: [group], at: 'tomorrow' }), 400);
  await no(add(coach, { file: 999999, teams: [group] }), 400);
  await no(add(coach, { file: pdf.id, teams: [group], at: Date.parse('1999-12-31') }), 400);
  await no(add(coach, { file: pdf.id, teams: [group], at: Date.now() + 11 * 365 * 864e5 }), 400);
  await no(add(g1, { file: pdf.id, teams: [group] }), 400); // students add files, but only their own
  // Another coach cannot put this coach's file in a team of theirs
  const theirs = (await ok(other('POST', '/teams', { name: 'Theirs', emails: emails(1, 31) }))).id;
  let refused = await no(add(other, { file: pdf.id, teams: [theirs] }), 400);
  assert.equal(refused.error, 'Choose the file again.');

  // At once, to a group and a team together; from a time; once the debate is ticked off; both
  await ok(add(coach, { file: pdf.id, teams: [group, three], title: '', note: 'Read before Friday' }));
  await ok(add(coach, { file: md.id, teams: [group], title: 'Later guide', at: Date.now() + hour }));
  await ok(add(coach, { file: txt.id, teams: [group], title: 'After the debate', item: gd }));
  await ok(add(coach, { file: txt.id, teams: [group], title: 'Debate and time', item: gd, at: Date.now() + hour }));

  const mine = await list(g1);
  assert.deepEqual(mine.map(r => r.title).sort(), ['After the debate', 'Case file'], 'g1 ticked the debate off');
  assert.equal(mine.find(r => r.title === 'Case file').note, 'Read before Friday');
  assert.ok(!('at' in mine[0]) && !('item' in mine[0]), 'pupils do not see the schedule');
  const g3 = s[7];
  assert.deepEqual(
    (await list(g3)).map(r => r.title),
    ['Case file'],
  );
  await ok(g3('PUT', `/items/${gd}/done/${g3.me.id}`, { date: '2026-01-05' }));
  assert.equal((await list(g3)).length, 2, 'appears once they tick it off');
  await ok(g3('PUT', `/items/${gd}/done/${g3.me.id}`, { date: null }));
  assert.equal((await list(g3)).length, 1, 'and goes again if they clear the tick');

  const all = await list(coach);
  assert.equal(all.length, 4);
  const later = all.find(r => r.title === 'Later guide'),
    after = all.find(r => r.title === 'After the debate'),
    both = all.find(r => r.title === 'Debate and time');
  assert.equal(later.seen, 0);
  assert.equal(after.seen, 2);
  assert.equal(after.of, 6);
  assert.equal(after.itemTitle, 'THW abolish zoos');
  assert.equal(both.seen, 0);
  assert.equal((await list(s[0], three)).length, 1, 'the team got the file at once too');

  // Opening a file: a PDF opens in the browser, text is sent as plain text; hidden files are not there
  let r = await g1.raw(`/references/${mine.find(x => x.title === 'Case file').id}/file`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'application/pdf');
  assert.match(r.headers.get('content-disposition'), /^inline; filename="Case file.pdf"/);
  assert.equal(r.headers.get('content-security-policy'), null);
  assert.match(Buffer.from(await r.arrayBuffer()).toString(), /^%PDF-1.4/);
  r = await g1.raw(`/references/${mine.find(x => x.title === 'Case file').id}/file?download=1`);
  assert.match(r.headers.get('content-disposition'), /^attachment/);
  r = await coach.raw(`/references/${later.id}/file`);
  assert.equal(r.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.match(r.headers.get('content-disposition'), /filename\*=UTF-8''Guide%20%C4%8D%C4%87%C5%BE\.md/);
  assert.ok(r.headers.get('content-security-policy'), 'text files keep the strict rules');
  assert.equal(await r.text(), '# Guide\n\nSome **bold** words.\n');
  assert.equal((await g1.raw(`/references/${later.id}/file`)).status, 404, 'not before its time');
  assert.equal((await s[0].raw(`/references/${after.id}/file`)).status, 404, 'not in their team');

  // Changing the time makes it appear; only the coach and admins change or delete
  await no(g1('PATCH', '/references/' + later.id, { title: 'X', at: null }), 404); // hidden from them: not there at all
  await ok(coach('PATCH', '/references/' + later.id, { title: 'Guide', note: '', at: Date.now() - 1000 }));
  assert.ok((await list(g1)).some(x => x.title === 'Guide'));
  await no(coach('PATCH', '/references/' + later.id, { title: 'Guide', item: item }), 400);

  // A file that waits for both a time and a tick appears once both have come, and the coach may set both later
  await ok(coach('PATCH', '/references/' + both.id, { title: 'Debate and time', item: gd, at: Date.now() - 1000 }));
  assert.ok(
    (await list(g1)).some(x => x.title === 'Debate and time'),
    'g1 ticked it off',
  );
  assert.ok(!(await list(g3)).some(x => x.title === 'Debate and time'), 'g3 cleared the tick');
  assert.equal((await list(coach)).find(x => x.id === both.id).seen, 2);

  // A deleted debate does not release what waited for it
  await ok(coach('DELETE', '/items/' + gd));
  assert.ok(!(await list(g1)).some(x => x.title === 'After the debate'));
  const orphan = (await list(coach)).find(x => x.title === 'After the debate');
  assert.equal(orphan.after, true);
  assert.equal(orphan.item, null);
  assert.equal(orphan.seen, 0);

  // Deleting: the file stays while another team still has it, and goes with the last one
  const db = feedDb,
    files = () => db.prepare('SELECT count(*) n FROM ref_files').get().n;
  const before = files();
  await no(g1('DELETE', '/references/' + all.find(x => x.title === 'Case file').id));
  await ok(coach('DELETE', '/references/' + all.find(x => x.title === 'Case file').id));
  assert.equal(files(), before, 'the team still has the PDF');
  await ok(coach('DELETE', '/references/' + (await list(coach, three))[0].id));
  assert.equal(files(), before - 1);
  await ok(coach('DELETE', '/references/' + both.id));
  assert.equal(files(), before - 1, 'the text file is still used once');

  // Deleting a group keeps its students and their speeches, and its files go too
  await ok(coach('DELETE', '/teams/' + group));
  assert.equal(db.prepare('SELECT count(*) n FROM refs').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) n FROM speeches WHERE id = ?').get(sp6).n, 1);

  // At most 500 reference files in a team
  const last = await ok(upload(coach, 'last.txt', 'last'));
  const fill = db.prepare("INSERT INTO refs (team_id, file_id, title, created) VALUES (?, ?, 'Filler', 1)");
  for (let i = 0; i < 500; i++) fill.run(lone, last.id);
  refused = await no(add(coach, { file: last.id, teams: [lone] }), 400);
  assert.equal(refused.error, 'This team has too many reference files. Delete some first.');
  db.close();
});

test('learning materials that are reference files', async () => {
  const up = async (name, role) => {
    const c = client();
    await ok(c('POST', '/signup', { name, email: name + '@m.org', role, password: 'long-password-1', lang: 'en' }));
    c.me = (await c('GET', '/me')).user;
    return c;
  };
  const coach = await up('mcoach', 'coach'),
    rival = await up('mrival', 'coach'),
    [p1, p2, p3] = await Promise.all(['mp1', 'mp2', 'mp3'].map(n => up(n, 'speaker')));
  const t1 = (await ok(coach('POST', '/teams', { name: 'M1', emails: [p1.me.email, p2.me.email] }))).id,
    t2 = (await ok(coach('POST', '/teams', { name: 'M2', emails: [p3.me.email] }))).id,
    t3 = (await ok(rival('POST', '/teams', { name: 'M3', emails: [p1.me.email] }))).id;
  const upload = (name, data) =>
    ok(coach('POST', '/ref-files?name=' + name, Buffer.from(data), { 'Content-Type': 'application/octet-stream' }));
  const pdf = await upload('case.pdf', '%PDF-1.4\n%%EOF\n'),
    md = await upload('guide.md', '# Guide\n'),
    txt = await upload('private.txt', 'only for M2\n');
  // The PDF in M1 from tomorrow; the guide shared on the coach's page; the text file only in M2
  await ok(coach('POST', '/references', { file: pdf.id, teams: [t1], title: 'Case', at: Date.now() + 864e5 }));
  await ok(coach('POST', '/references', { file: md.id, teams: [t2], title: 'Guide', share: 'public' }));
  await ok(coach('POST', '/references', { file: txt.id, teams: [t2], title: 'Private' }));
  const refOf = async (t, title) =>
    (await ok(coach('GET', `/teams/${t}/references`))).refs.find(r => r.title === title);
  const caseRef = await refOf(t1, 'Case'),
    guide = await refOf(t2, 'Guide'),
    secret = await refOf(t2, 'Private');

  // The suggestions: this team's files and the coach's shared ones, only for the coach and admins
  const offered = (await ok(coach('GET', `/teams/${t1}/material-files`))).files;
  assert.deepEqual(offered.map(f => f.title).sort(), ['Case', 'Guide']);
  await no(p1('GET', `/teams/${t1}/material-files`));
  await no(rival('GET', `/teams/${t1}/material-files`), 404);

  const material = body => coach('POST', '/items', { teams: [t1], kind: 'material', share: '', ...body });
  await ok(material({ file: caseRef.id }));
  await ok(material({ file: guide.id, share: 'public' }));
  const refused = await no(material({ file: secret.id }), 400, 'a file of another team that is not shared');
  assert.equal(refused.error, 'Choose one of the files from the list.');
  await no(material({ file: 999999 }), 400);
  await no(
    rival('POST', '/items', { teams: [t3], kind: 'material', file: caseRef.id }),
    400,
    "another coach cannot use this coach's file",
  );

  // Pupils open it through the material, even before the file shows in References
  const [g, c] = (await ok(p1('GET', '/teams/' + t1))).materials;
  assert.equal(c.link, 'Case');
  assert.equal(c.file, 'pdf');
  assert.equal(g.file, 'md');
  assert.equal((await ok(p1('GET', `/teams/${t1}/references`))).refs.length, 0, 'not in References yet');
  const got = await p1('GET', `/items/${c.id}/file`);
  assert.equal(got.status, 200);
  assert.match(got.file.toString(), /^%PDF/);
  await no(p3('GET', `/items/${c.id}/file`), 404, 'not in the team');

  // Shared on the coach's page, the file opens there too; a material that is not shared does not
  const key = (await ok(coach('GET', '/me'))).user.library,
    guest = client();
  const lib = await ok(guest('GET', '/public/library/' + key));
  assert.equal(lib.materials.find(m => m.id === g.id).file, 'md');
  assert.equal((await guest('GET', `/public/library/${key}/items/${g.id}/file`)).status, 200);
  await no(guest('GET', `/public/library/${key}/items/${c.id}/file`), 404);

  // Back to a web link; and a material whose file is deleted keeps its name without the file
  await ok(coach('PATCH', '/items/' + c.id, { link: 'example.org/case', comment: '', share: '' }));
  assert.equal((await ok(p1('GET', '/teams/' + t1))).materials.find(m => m.id === c.id).file, null);
  await no(p1('GET', `/items/${c.id}/file`), 404);
  await ok(coach('DELETE', '/references/' + guide.id));
  const left = (await ok(p1('GET', '/teams/' + t1))).materials.find(m => m.id === g.id);
  assert.equal(left.link, 'Guide');
  assert.equal(left.file, null);
});

test("speakers' own reference files, editing Markdown, and the motions of speeches", async () => {
  const up = async (name, role) => {
    const c = client();
    await ok(c('POST', '/signup', { name, email: name + '@k.org', role, password: 'long-password-1', lang: 'en' }));
    c.me = (await c('GET', '/me')).user;
    return c;
  };
  const coach = await up('kcoach', 'coach'),
    [p1, p2, out] = await Promise.all(['kp1', 'kp2', 'kout'].map(n => up(n, 'speaker'))),
    g = await Promise.all(['kg1', 'kg2', 'kg3', 'kg4', 'kg5'].map(n => up(n, 'speaker')));
  const t = (await ok(coach('POST', '/teams', { name: 'K', emails: [p1.me.email, p2.me.email] }))).id,
    grp = (await ok(coach('POST', '/teams', { name: 'KG', kind: 'group', emails: g.map(x => x.me.email) }))).id;
  const upload = (who, name, data) =>
    who('POST', '/ref-files?name=' + name, Buffer.from(data), { 'Content-Type': 'application/octet-stream' });

  /* ---------- a speaker adds a file to their own team ---------- */
  const f = await ok(upload(p1, 'mine.md', '# Mine\n'), 'speakers upload too');
  await no(p1('POST', '/references', { file: f.id, teams: [grp], title: 'Mine' }), 404, 'not a team they are in');
  const day = Date.now() + 864e5;
  await ok(p1('POST', '/references', { file: f.id, teams: [t], title: 'Mine', at: day, share: 'public' }));
  const seen = async who => (await ok(who('GET', `/teams/${t}/references`))).refs;
  const [mine] = await seen(p1);
  assert.deepEqual([mine.title, mine.by.id, mine.can], ['Mine', p1.me.id, true]);
  assert.ok(mine.since <= Date.now(), 'shows at once, whatever date was sent');
  assert.deepEqual(
    (await seen(p2)).map(r => [r.title, r.can]),
    [['Mine', false]],
    'the partner sees it but cannot change it',
  );
  assert.equal((await seen(coach))[0].can, true, 'the coach can change it');
  await no(p2('PATCH', '/references/' + mine.id, { title: 'Theirs' }));
  await ok(p1('PATCH', '/references/' + mine.id, { title: 'Mine too', share: 'public' }));
  await no(out('GET', `/references/${mine.id}/file`), 404);

  // On the speaker's own shared page, not on the coach's
  const key = (await ok(p1('GET', '/me'))).user.library;
  const page = await ok(client()('GET', '/public/library/' + key));
  assert.deepEqual([page.speaker, page.refs.map(r => r.title)], [true, ['Mine too']]);
  await ok(coach('POST', '/me/library'));
  const coachPage = await ok(client()('GET', '/public/library/' + (await ok(coach('GET', '/me'))).user.library));
  assert.equal(coachPage.refs.length, 0);

  /* ---------- editing a Markdown file on the page ---------- */
  await ok(p1('PUT', `/references/${mine.id}/text`, { text: '# Changed\n' }));
  assert.equal(await p2.raw(`/references/${mine.id}/file`).then(r => r.text()), '# Changed\n');
  await no(p2('PUT', `/references/${mine.id}/text`, { text: 'no' }), 403);
  await ok(coach('PUT', `/references/${mine.id}/text`, { text: '# Coach\n' }));
  await no(p1('PUT', `/references/${mine.id}/text`, { text: '' }), 400, 'empty');
  await no(p1('PUT', `/references/${mine.id}/text`, {}), 400);
  const pdf = await ok(upload(coach, 'c.pdf', '%PDF-1.4\n%%EOF\n'));
  await ok(coach('POST', '/references', { file: pdf.id, teams: [t], title: 'Coach PDF' }));
  const cpdf = (await seen(coach)).find(r => r.title === 'Coach PDF');
  await no(coach('PUT', `/references/${cpdf.id}/text`, { text: 'x' }), 400, 'not a PDF');
  await no(p1('PUT', `/references/${cpdf.id}/text`, { text: 'x' }), 403, "not the coach's file");
  await no(p1('DELETE', '/references/' + cpdf.id), 403);

  /* ---------- in a group, everyone sees a student's file, with the student's name ---------- */
  const gf = await ok(upload(g[0], 'g.txt', 'group note\n'));
  await ok(g[0]('POST', '/references', { file: gf.id, teams: [grp], title: 'Student file' }));
  const gref = (await ok(g[0]('GET', `/teams/${grp}/references`))).refs[0];
  const fellow = (await ok(g[1]('GET', `/teams/${grp}/references`))).refs;
  assert.deepEqual(
    fellow.map(r => [r.title, r.by, r.can]),
    [['Student file', { id: g[0].me.id, name: 'kg1' }, false]],
    'a fellow student sees the file and who added it, and cannot change it',
  );
  assert.equal(await g[1].raw(`/references/${gref.id}/file`).then(r => r.text()), 'group note\n');
  await no(g[1]('PATCH', '/references/' + gref.id, { title: 'Mine now' }));
  await no(g[1]('PUT', `/references/${gref.id}/text`, { text: 'mine now' }));
  await no(g[1]('DELETE', '/references/' + gref.id));
  await no(p1('GET', `/references/${gref.id}/file`), 404, 'not for people outside the group');
  assert.equal((await ok(g[1]('GET', '/teams/' + grp))).speakers.length, 1, 'the group itself still lists only them');
  // A file that the coach adds still waits for its date, also when a student's file shows at once
  const later = await ok(upload(coach, 'later.txt', 'later\n'));
  await ok(coach('POST', '/references', { file: later.id, teams: [grp], title: 'Later', at: day }));
  assert.equal((await ok(g[1]('GET', `/teams/${grp}/references`))).refs.length, 1);
  assert.equal((await ok(coach('GET', `/teams/${grp}/references`))).refs.length, 2);
  await ok(coach('DELETE', '/references/' + gref.id));

  /* ---------- the motions of speeches ---------- */
  const db = new DatabaseSync(path.join(dir, 'tracker.db'));
  const speech = (who, motion, tournament, date) =>
    db
      .prepare(
        "INSERT INTO speeches (user_id, uploaded, motion, tournament, tournament_date, status) VALUES (?, ?, ?, ?, ?, 'done')",
      )
      .run(who.me.id, Date.now(), motion, tournament, date);
  speech(p1, 'THW ban zoos', 'Open A', '2026-02-01');
  speech(p1, 'thw  ban ZOOS', 'Open B', '2026-01-01'); // the same motion, once
  speech(p2, 'THW tax sugar', 'Open A', '2026-02-01');
  db.close();
  assert.deepEqual(
    (await ok(p1('GET', `/teams/${t}/speech-motions`))).motions.map(m => m.text),
    ['THW ban zoos'],
    'a speaker: their own',
  );
  assert.deepEqual(
    (await ok(coach('GET', `/teams/${t}/speech-motions`))).motions.map(m => m.text).sort(),
    ['THW ban zoos', 'THW tax sugar'],
    'the coach: the pupils of this team',
  );
  await no(out('GET', `/teams/${t}/speech-motions`), 404);
  assert.equal((await ok(p1('GET', `/teams/${t}/weak-types`))).why, 'none', 'no record from Debate Directory here');
  assert.equal((await ok(p1('GET', `/teams/${t}/dd-motions`))).state, 'off');
});
