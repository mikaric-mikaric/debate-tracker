'use strict';
// Reference files: who uploads, sees and changes them, when they appear, and learning materials that are such files
const { startSite, ok, no } = require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');

const upload = (who, name, data) => who('POST', '/ref-files?name=' + encodeURIComponent(name), Buffer.from(data));
// Sends a file in pieces, without saying its size first. The server may answer before the last piece.
async function inPieces(who, url, pieces) {
  const { req, answer } = who.open('POST', url);
  let answered = false;
  answer.finally(() => (answered = true)).catch(() => {});
  for (const p of pieces)
    if (!answered && !req.write(p)) await Promise.race([answer, new Promise(z => req.once('drain', z))]);
  if (!answered) req.end();
  return answer;
}
const team = async (coach, name, people, kind = 'team') =>
  (await ok(coach('POST', '/teams', { name, kind, emails: people.map(p => p.me.email) }), name)).id;

test('files appear at once, from a time, or once a debate is ticked off', async t => {
  const site = await startSite(t),
    db = site.db();
  const [coach, other] = await Promise.all(['coach', 'other'].map(n => site.signUp(n, 'coach'))),
    [g1, g2, g3, g4, g5, g6, ana, ben] = await Promise.all(
      ['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'ana', 'ben'].map(n => site.signUp(n, 'speaker')),
    );
  const group = await team(coach, 'Class', [g1, g2, g3, g4, g5, g6], 'group'),
    three = await team(coach, 'Three', [ana, ben]);
  const debate = { kind: 'debate', link: 'youtu.be/abc', comment: '' };
  await ok(coach('POST', '/items', { ...debate, motion: 'THW abolish zoos', teams: [group] }));
  await ok(coach('POST', '/items', { ...debate, motion: 'THW ban homework', teams: [three] }));
  const firstDebate = async id => (await ok(coach('GET', '/teams/' + id))).debates[0].id,
    gd = await firstDebate(group),
    elsewhere = await firstDebate(three);
  for (const p of [g1, g2]) await ok(p('PUT', `/items/${gd}/done/${p.me.id}`, { date: '2026-01-02' }));

  await ok(upload(g1, 'notes.txt', 'hi'), 'speakers upload files too');
  await no(upload(coach, 'virus.exe', 'MZ'), 400);
  await no(upload(coach, 'fake.pdf', 'not a pdf'), 400);
  await no(upload(coach, 'empty.txt', ''), 400);
  await no(upload(coach, 'bad.txt', Buffer.from([0xff, 0xfe, 0x00, 0x41])), 400);
  const piece = Buffer.alloc(1024 * 1024, 'a'),
    big = await no(inPieces(coach, '/ref-files?name=big.txt', [...Array(20).fill(piece), Buffer.from('a')]), 413);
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
  const theirs = await team(other, 'Theirs', [ben]);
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
  assert.equal((await list(ana, three)).length, 1, 'the team got the file at once too');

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
  assert.equal((await ana.raw(`/references/${after.id}/file`)).status, 404, 'not in their team');

  // Changing the time makes it appear; only the coach and admins change or delete
  await no(g1('PATCH', '/references/' + later.id, { title: 'X', at: null }), 404); // hidden from them: not there at all
  await ok(coach('PATCH', '/references/' + later.id, { title: 'Guide', note: '', at: Date.now() - 1000 }));
  assert.ok((await list(g1)).some(x => x.title === 'Guide'));
  await no(coach('PATCH', '/references/' + later.id, { title: 'Guide', item: elsewhere }), 400);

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
  const files = () => db.prepare('SELECT count(*) n FROM ref_files').get().n;
  const before = files();
  await no(g1('DELETE', '/references/' + all.find(x => x.title === 'Case file').id));
  await ok(coach('DELETE', '/references/' + all.find(x => x.title === 'Case file').id));
  assert.equal(files(), before, 'the team still has the PDF');
  await ok(coach('DELETE', '/references/' + (await list(coach, three))[0].id));
  assert.equal(files(), before - 1);
  await ok(coach('DELETE', '/references/' + both.id));
  assert.equal(files(), before - 1, 'the text file is still used once');

  // The files of a deleted group go too
  await ok(coach('DELETE', '/teams/' + group));
  assert.equal(db.prepare('SELECT count(*) n FROM refs').get().n, 0);

  // At most 500 reference files in a team
  const last = await ok(upload(coach, 'last.txt', 'last'));
  const fill = db.prepare("INSERT INTO refs (team_id, file_id, title, created) VALUES (?, ?, 'Filler', 1)");
  for (let i = 0; i < 500; i++) fill.run(three, last.id);
  refused = await no(add(coach, { file: last.id, teams: [three] }), 400);
  assert.equal(refused.error, 'This team has too many reference files. Delete some first.');
});

test('learning materials that are reference files', async t => {
  const site = await startSite(t);
  const coach = await site.signUp('mcoach', 'coach'),
    rival = await site.signUp('mrival', 'coach'),
    [p1, p2, p3] = await Promise.all(['mp1', 'mp2', 'mp3'].map(n => site.signUp(n, 'speaker')));
  const t1 = (await ok(coach('POST', '/teams', { name: 'M1', emails: [p1.me.email, p2.me.email] }))).id,
    t2 = (await ok(coach('POST', '/teams', { name: 'M2', emails: [p3.me.email] }))).id,
    t3 = (await ok(rival('POST', '/teams', { name: 'M3', emails: [p1.me.email] }))).id;
  const send = async (name, data) => ok(upload(coach, name, data));
  const pdf = await send('case.pdf', '%PDF-1.4\n%%EOF\n'),
    md = await send('guide.md', '# Guide\n'),
    txt = await send('private.txt', 'only for M2\n');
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
    guest = site.client();
  const lib = await ok(guest('GET', '/public/library/' + key));
  assert.equal(lib.materials.find(m => m.id === g.id).file, 'md');
  assert.equal((await guest('GET', `/public/library/${key}/items/${g.id}/file`)).status, 200);
  await no(guest('GET', `/public/library/${key}/items/${c.id}/file`), 404);

  // Whoever may change the file edits its text from the material: the coach, admins, and the speaker who added it.
  // What the page is told (canEdit) is what the server then allows.
  const mine = await ok(upload(p1, 'mine.txt', 'mine\n'));
  await ok(p1('POST', '/references', { file: mine.id, teams: [t1], title: 'Mine' }));
  await ok(material({ file: (await refOf(t1, 'Mine')).id }));
  const boss = await site.admin(),
    editable = async who =>
      Object.fromEntries((await ok(who('GET', '/teams/' + t1))).materials.map(m => [m.link, m.canEdit]));
  assert.deepEqual(await editable(coach), { Case: false, Guide: true, Mine: true }, 'not a PDF');
  assert.deepEqual(await editable(boss), { Case: false, Guide: true, Mine: true });
  assert.deepEqual(await editable(p1), { Case: false, Guide: false, Mine: true });
  assert.deepEqual(await editable(p2), { Case: false, Guide: false, Mine: false });
  const ofMine = (await ok(p1('GET', '/teams/' + t1))).materials.find(m => m.link === 'Mine');
  assert.ok(!('file_by' in ofMine) && !('file_coach' in ofMine), 'whose file it is stays on the server');
  await ok(p1('PUT', `/references/${ofMine.ref_id}/text`, { text: 'changed\n' }));
  assert.equal(await p2.raw(`/items/${ofMine.id}/file`).then(r => r.text()), 'changed\n');
  await no(p2('PUT', `/references/${ofMine.ref_id}/text`, { text: 'no' }), 403);
  await no(p1('PUT', `/references/${g.ref_id}/text`, { text: 'no' }), 404, 'a file of a team they are not in');
  // The guide is in M2. A coach who gets only M1 does not change it.
  const moved = id => site.db().prepare('UPDATE teams SET coach_id = ? WHERE id = ?').run(id, t1);
  moved(rival.me.id);
  assert.deepEqual(await editable(rival), { Case: false, Guide: false, Mine: true });
  await no(rival('PUT', `/references/${g.ref_id}/text`, { text: 'no' }), 404);
  moved(coach.me.id);

  // Back to a web link; and a material whose file is deleted keeps its name without the file
  await ok(coach('PATCH', '/items/' + c.id, { link: 'example.org/case', comment: '', share: '' }));
  assert.equal((await ok(p1('GET', '/teams/' + t1))).materials.find(m => m.id === c.id).file, null);
  await no(p1('GET', `/items/${c.id}/file`), 404);
  await ok(coach('DELETE', '/references/' + guide.id));
  const left = (await ok(p1('GET', '/teams/' + t1))).materials.find(m => m.id === g.id);
  assert.equal(left.link, 'Guide');
  assert.equal(left.file, null);
});

test("speakers' own reference files, editing Markdown, and the motions of speeches", async test => {
  const site = await startSite(test);
  const coach = await site.signUp('kcoach', 'coach'),
    [p1, p2, out] = await Promise.all(['kp1', 'kp2', 'kout'].map(n => site.signUp(n, 'speaker'))),
    g = await Promise.all(['kg1', 'kg2', 'kg3', 'kg4', 'kg5'].map(n => site.signUp(n, 'speaker')));
  const t = (await ok(coach('POST', '/teams', { name: 'K', emails: [p1.me.email, p2.me.email] }))).id,
    grp = (await ok(coach('POST', '/teams', { name: 'KG', kind: 'group', emails: g.map(x => x.me.email) }))).id;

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
  const page = await ok(site.client()('GET', '/public/library/' + key));
  assert.deepEqual([page.speaker, page.refs.map(r => r.title)], [true, ['Mine too']]);
  await ok(coach('POST', '/me/library'));
  const coachPage = await ok(site.client()('GET', '/public/library/' + (await ok(coach('GET', '/me'))).user.library));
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
  const db = site.db();
  const speech = (who, motion, tournament, date) =>
    db
      .prepare(
        "INSERT INTO speeches (user_id, uploaded, motion, tournament, tournament_date, status) VALUES (?, ?, ?, ?, ?, 'done')",
      )
      .run(who.me.id, Date.now(), motion, tournament, date);
  speech(p1, 'THW ban zoos', 'Open A', '2026-02-01');
  speech(p1, 'thw  ban ZOOS', 'Open B', '2026-01-01'); // the same motion, once
  speech(p2, 'THW tax sugar', 'Open A', '2026-02-01');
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

test('a coach can leave only a few uploads unused, and send two at a time', async t => {
  const site = await startSite(t);
  const coach = await site.signUp('uploader', 'coach');
  await site.signUp('pupil', 'speaker');
  const team = (await ok(coach('POST', '/teams', { name: 'Uploads', emails: ['pupil@x.org'] }))).id;
  const ids = [];
  for (let i = 0; i < 20; i++) ids.push((await ok(upload(coach, `n${i}.txt`, 'notes ' + i))).id);
  const full = await upload(coach, 'one-more.txt', 'more');
  assert.equal(full.status, 429, 'twenty files wait to be added already');
  assert.match(full.error, /without being added/);
  // Adding one to a team makes room again
  await ok(coach('POST', '/references', { file: ids[0], teams: [team] }));
  await ok(upload(coach, 'one-more.txt', 'more'));
  for (const id of ids.slice(1, 6)) await ok(coach('POST', '/references', { file: id, teams: [team] }));
  // Two uploads that are still arriving: a third waits
  const a = coach.open('POST', '/ref-files?name=a.txt'),
    b = coach.open('POST', '/ref-files?name=b.txt');
  a.req.write('first part ');
  b.req.write('first part ');
  await new Promise(r => setTimeout(r, 200));
  const third = await upload(coach, 'c.txt', 'third');
  assert.equal(third.status, 429);
  assert.match(third.error, /other uploads/);
  a.req.end('done');
  b.req.end('done');
  assert.equal((await a.answer).status, 200);
  assert.equal((await b.answer).status, 200);
  await ok(upload(coach, 'c.txt', 'third'), 'room again once they finished');
  // Someone else's limit is their own
  const other = await site.signUp('second', 'coach');
  await ok(upload(other, 'x.txt', 'mine'));
});

test('download names keep every character, safely', async t => {
  const site = await startSite(t);
  const coach = await site.signUp('names', 'coach');
  await site.signUp('reader', 'speaker');
  const team = (await ok(coach('POST', '/teams', { name: 'Names', emails: ['reader@x.org'] }))).id;
  const f = await ok(upload(coach, `Bob's (draft) *č".txt`, 'text'));
  await ok(coach('POST', '/references', { file: f.id, teams: [team] }));
  const ref = (await ok(coach('GET', `/teams/${team}/references`))).refs[0];
  const r = await coach('GET', `/references/${ref.id}/file`);
  assert.equal(r.status, 200);
  assert.equal(
    r.headers.get('content-disposition'),
    `attachment; filename="Bob's (draft) *__.txt"; filename*=UTF-8''Bob%27s%20%28draft%29%20%2A%C4%8D%22.txt`,
  );
  assert.equal(
    r.headers.get('cache-control'),
    'private, no-cache',
    'the browser asks each time whether it may still have it',
  );
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});

test('part of a file, and only if it is still the same file', async t => {
  const site = await startSite(t),
    coach = await site.signUp('parts', 'coach'),
    pupil = await site.signUp('reader', 'speaker');
  const id = await team(coach, 'Parts', [pupil]),
    f = await ok(upload(coach, 'long.md', '0123456789'));
  await ok(coach('POST', '/references', { file: f.id, teams: [id] }));
  const ref = (await ok(pupil('GET', `/teams/${id}/references`))).refs[0],
    get = headers => pupil('GET', `/references/${ref.id}/file`, null, headers);
  const whole = await ok(get());
  assert.equal(whole.file.toString(), '0123456789');
  assert.equal(whole.headers.get('accept-ranges'), 'bytes');
  const code = whole.headers.get('etag');
  assert.equal((await get({ 'If-None-Match': code })).status, 304, 'the browser has it already');

  for (const [range, text, said] of [
    ['bytes=0-3', '0123', 'bytes 0-3/10'],
    ['bytes=7-', '789', 'bytes 7-9/10'],
    ['bytes=-2', '89', 'bytes 8-9/10'],
    ['bytes=8-500', '89', 'bytes 8-9/10'],
    ['bytes=-500', '0123456789', 'bytes 0-9/10'],
  ]) {
    const r = await get({ Range: range });
    assert.deepEqual([r.status, r.file.toString()], [206, text], range);
    assert.equal(r.headers.get('content-range'), said);
    assert.equal(r.headers.get('content-length'), String(text.length));
  }
  const past = await get({ Range: 'bytes=10-' });
  assert.equal(past.status, 416, 'there is nothing after the end');
  assert.equal(past.headers.get('content-range'), 'bytes */10');
  // What we do not understand gives the whole file
  for (const range of ['bytes=-', 'bytes=0-1,4-5', 'lines=1-2'])
    assert.equal((await get({ Range: range })).status, 200);

  // A download goes on only if the file is the one it started with
  assert.equal((await get({ Range: 'bytes=5-', 'If-Range': code })).status, 206);
  await ok(coach('PUT', `/references/${ref.id}/text`, { text: 'Something else' }));
  const changed = await get({ Range: 'bytes=5-', 'If-Range': code });
  assert.deepEqual([changed.status, changed.file.toString()], [200, 'Something else']);
  assert.notEqual(changed.headers.get('etag'), code);
  // Someone who left the team gets nothing, even with the code of a copy they had
  await ok(coach('PATCH', '/teams/' + id, { name: 'Parts', emails: [(await site.signUp('new', 'speaker')).me.email] }));
  assert.equal((await get({ 'If-None-Match': changed.headers.get('etag') })).status, 404);
});
