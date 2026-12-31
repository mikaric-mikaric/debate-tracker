'use strict';
// Run with: npm run test:browser. Opens the site in a real browser (Chromium, through Playwright) and goes through
// the main tasks the way people do them: sign in, create a team, add and tick a debate, upload a speech, comment on it,
// open the calendar, and the admin's first sign-in. Any error in the page fails the test.
// Uses a temporary database and a stand-in for the speech model, never your real data.
// If Playwright cannot find its browser, run: npx playwright install chromium
const { sharedSite, tempDir, removeDir, until, ok } = require('./helpers');
const browserPage = require('./browser-page');
const { transcriber } = require('./stand-ins/transcriber');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const dir = tempDir('browser'),
  site = sharedSite(transcriber(dir, 2000)); // 2 seconds, so the test opens the speech before it is ready
const { open, signIn, signInHere, noErrors } = browserPage(site);
test.after(() => removeDir(dir));

// Without the tutorial, which would cover the page. browser-tour.js tests that.
async function signUp(name, role) {
  const c = await site.signUp(name, role);
  await ok(c('PUT', '/me/tutorial', { seen: 2 }), name);
  return c;
}

test('coach and speaker: team, debate, speech, comment and calendar', async () => {
  await signUp('coach', 'coach');
  await signUp('ana', 'speaker');
  await signUp('ben', 'speaker');

  // The coach creates a team and adds a debate
  const coach = await open();
  await signIn(coach, 'coach@x.org', 'long-password-1');
  await coach.locator('#first-team').click();
  await coach.locator('#f-name').fill('Lions');
  await coach.locator('#f-emails').fill('ana@x.org\nben@x.org'); // one per line; a team has 1 to 5
  await coach.locator('#save').click();
  // A team page opens on Upload speech, the first tab
  assert.equal(await coach.locator('.views button').first().getAttribute('id'), 'view-upload');
  assert.equal(await coach.locator('#view-upload').getAttribute('aria-pressed'), 'true');
  assert.equal(await coach.locator('.views button').nth(1).getAttribute('id'), 'view-timer');
  assert.equal(await coach.locator('#tab-strip #view-timer').count(), 0, 'Timer is not in the row that scrolls');
  await coach.locator('#view-training').click();
  // The open tab covers the lower edge of the orange header, which would otherwise show as a thin line under it
  const bottom = sel => coach.locator(sel).evaluate(e => e.getBoundingClientRect().bottom);
  assert.ok((await bottom('#view-training')) >= (await bottom('header')) + 1.9, 'no orange line under the open tab');
  await coach.locator('#add-debates').click();
  await coach.locator('#f-link').fill('youtube.com/watch?v=abc');
  await coach.locator('#f-motion').fill('This house would ban homework');
  await coach.locator('#save').click();
  await coach.locator('#list-debates').getByText('This house would ban homework').waitFor();

  // A speaker ticks it off, and it stays ticked after a reload
  const ana = await open();
  await signIn(ana, 'ana@x.org', 'long-password-1');
  await ana.locator('#view-training').click();
  await ana.locator('#fold-debates').click(); // to keep seeing what is ticked
  const box = ana.locator('#list-debates input[type=checkbox]:not([disabled])');
  await box.check();
  await ana.locator('#toast').getByText('Watched by you.').waitFor();
  await ana.reload();
  await ana.locator('#view-training').click();
  assert.equal(await ana.locator('#list-debates input[type=checkbox]:not([disabled])').isChecked(), true);

  // The speaker uploads a recording; the stand-in model "transcribes" it
  await ana.locator('#view-upload').click();
  await ana.locator('#up-file').setInputFiles({
    name: 'speech.mp3',
    mimeType: 'audio/mpeg',
    buffer: Buffer.from('Homework takes time away from sleep.'),
  });
  await ana.locator('#up-lang').selectOption('en');
  await ana.locator('#up-send').click();
  await ana
    .locator('#toast')
    .getByText(/Uploaded/)
    .waitFor();
  await ana.locator('#view-speeches').click();
  await ana.locator('[id^=recent-]').first().click();
  await ana
    .getByText(/Waiting to be transcribed|Transcribing/)
    .first()
    .waitFor();
  // The page checks again every 20 seconds, so on a slow machine the transcript can show up after the next check
  await ana.getByText('Homework takes time away from sleep.').waitFor({ timeout: 45000 });

  // and comments on the whole speech
  await ana.getByRole('button', { name: 'Add feedback' }).click();
  await ana.locator('#f-text').fill('Give an example next time.');
  await ana.locator('#save').click();
  await ana.getByText('Give an example next time.').waitFor();

  // The coach sees the speech and the comment
  await coach.reload();
  await coach.locator('#view-speeches').click();
  await coach.locator('[id^=recent-]').first().click();
  await coach.getByText('Give an example next time.').waitFor();

  // The calendar shows the completed debate
  await ana.locator('#view-calendar').click();
  const today = await ana.evaluate(() => new Date().toLocaleDateString('sv')); // YYYY-MM-DD, as the page counts days
  await ana.locator(`#day-${today}`).click();
  await ana
    .locator('#cal-day')
    .getByText(/This house would ban homework/)
    .first()
    .waitFor();
  await ana.locator('#cal-day').getByText('Watched by you').waitFor();

  // Speakers see "you" and "partner" in place of names; the coach sees first names
  const texts = (page, sel) => page.locator(sel).allTextContents();
  assert.deepEqual(await texts(ana, '[id^=cal-who-]'), ['Both speakers', 'You', 'Partner']);
  await ana.locator('#view-training').click();
  assert.deepEqual(await texts(ana, '#tabs-debates button'), ['All', 'Left for you', 'Left for partner', 'Both done']);
  assert.deepEqual(await texts(ana, '#heads .sp'), ['You', 'Partner']);
  await coach.locator('#view-training').click();
  assert.deepEqual(await texts(coach, '#tabs-debates button'), ['All', 'Left for ana', 'Left for ben', 'Both done']);
  await coach.locator('#view-calendar').click();
  await coach.locator('#cal-who-both').waitFor();
  assert.deepEqual(await texts(coach, '[id^=cal-who-]'), ['Both speakers', 'ana', 'ben']);

  // Motions: a speaker sees only their own box; the coach sees how many practised, and unfolds the boxes to tick them
  await coach.locator('#view-motions').click();
  await coach.locator('#m-origin').selectOption('bank');
  await coach.locator('#motions').getByRole('button', { name: 'Add motion' }).click();
  await coach.locator('#f-text').fill('This house would test');
  await coach.locator('#save').click();
  await coach.locator('#m-list').getByText('Practised by 0 of 2').click();
  assert.equal(await coach.locator('#m-list .tick').count(), 2);
  await ana.locator('#view-motions').click();
  await ana.locator('#m-origin').selectOption('bank');
  await ana.locator('#m-list .tick').first().click();
  await ana.locator('#toast').getByText('Marked as practised.').waitFor();
  assert.match((await texts(ana, '#m-list .tick')).join(), /^YouPractised [^,]*$/);
  // The title turns grey for the speaker who practised it; for the coach, when everyone has
  await ana.locator('#m-list li.done').waitFor();
  const folded = coach.locator('#m-list .who-done summary');
  await folded.focus();
  await coach.evaluate(() => globalThis.document.dispatchEvent(new Event('visibilitychange'))); // the page looks for news at once
  await coach.locator('#m-list').getByText('Practised by 1 of 2').waitFor();
  assert.equal(await coach.locator('#m-list li.done').count(), 0);
  assert.ok(await folded.evaluate(e => e === e.ownerDocument.activeElement), 'the line keeps the keyboard focus');
  await ana.locator('.m-about').getByRole('button', { name: 'Prepare' }).click();
  await ana.locator('#m-shown').getByText('This house would test').waitFor();

  // The speeches are there again after the coach saves the team, also when nothing in it changed
  await coach.locator('#view-speeches').click();
  await coach.locator('#talk-note').waitFor();
  await coach.locator('#view-training').click();
  await coach.locator('#edit-team').click();
  await coach.locator('#dlg').getByRole('button', { name: 'Save' }).click();
  await coach.locator('#dlg').waitFor({ state: 'hidden' });
  await coach.locator('#view-speeches').click();
  await coach.locator('#talk-note').waitFor();

  // Coming back to the page looks at the server once, though the browser reports it in two ways
  await coach.waitForLoadState('networkidle');
  let looks = 0;
  coach.on('request', r => (looks += r.url().endsWith('/api/me')));
  await coach.evaluate(() => {
    const real = Date.now;
    Date.now = () => real() + 6000; // as if the last look was a while ago
    globalThis.document.dispatchEvent(new Event('visibilitychange'));
    globalThis.dispatchEvent(new Event('focus'));
    Date.now = real;
  });
  await coach.waitForLoadState('networkidle');
  await coach.waitForTimeout(300);
  assert.equal(looks, 1);

  // The profile page opens from the name in the header
  await ana.locator('#me').click();
  await ana.getByRole('heading', { name: 'Your profile' }).waitFor();
  await ana.locator('#pf-name').fill('Ana Petrović');
  await ana.locator('#pf-name-save').click();
  await ana.locator('#toast').getByText('Name saved.').waitFor();
  await ana.locator('#me').getByText('Ana Petrović').waitFor();
  await ana.locator('#pf-calendar').click();
  assert.match(await ana.locator('#pf-cal-add').getAttribute('href'), /^https:\/\/calendar\.google\.com\/.*cid=webcal/);
  const feed = await ana.locator('#pf-cal-url').inputValue();
  const ics = await (await fetch(feed)).text();
  assert.match(ics, /BEGIN:VCALENDAR/);
  await ana.locator('#pf-cal-off').click();
  await ana.locator('#pf-calendar').waitFor();
  await ana.locator('#pw').click();
  await ana.getByLabel('Current password').waitFor();

  noErrors(coach);
  noErrors(ana);
});

test('the text of .txt and .md files is edited in References and on a learning material', async () => {
  const coach = await signUp('ed', 'coach'),
    [kim, lee] = await Promise.all(['kim', 'lee'].map(n => signUp(n, 'speaker')));
  const { id } = await ok(coach('POST', '/teams', { name: 'Editors', emails: [kim.me.email, lee.me.email] }));
  const { id: other } = await ok(coach('POST', '/teams', { name: 'Others', emails: [kim.me.email] }));
  for (const [name, data] of [
    ['plain.txt', 'First line\n**not bold**\n'],
    ['guide.md', '# Guide\n'],
  ]) {
    const file = await ok(coach('POST', '/ref-files?name=' + name, Buffer.from(data)));
    await ok(coach('POST', '/references', { file: file.id, teams: [id], title: name }));
  }
  const refs = (await ok(coach('GET', `/teams/${id}/references`))).refs,
    ref = name => refs.find(r => r.title === name).id,
    txt = ref('plain.txt'),
    md = ref('guide.md');
  await ok(coach('POST', '/items', { teams: [id], kind: 'material', file: txt }));
  const { id: item } = (await ok(coach('GET', '/teams/' + id))).materials[0];
  const textOf = r => coach.raw(`/references/${r}/file`).then(x => x.text());

  // Edit text in the list opens the editor directly. A text file has no Markdown buttons.
  const page = await open();
  await signIn(page, 'ed@x.org', 'long-password-1');
  await page.locator('#view-references').click();
  await page.locator('#rt-' + txt).click();
  const box = page.locator('#ref-text');
  assert.equal(await box.inputValue(), 'First line\n**not bold**\n');
  assert.equal(await page.locator('.md-bar').count(), 0);
  await box.fill('Second line\n**not bold**\n');

  // Nothing typed is lost: not by opening another file, and not by closing this one
  await page.locator('#rt-' + md).click();
  await page.locator('#tmsg').getByText('Save or discard your changes first.').waitFor();
  await page.locator('#ro-' + txt).click();
  assert.equal(await box.inputValue(), 'Second line\n**not bold**\n');
  await page.locator('#ref-save').click();
  await page.locator('#ref-view .plain').getByText('**not bold**').waitFor();
  assert.equal(await textOf(txt), 'Second line\n**not bold**\n');

  // Also not when the other file was asked for first and arrives late, after some typing
  let arrive;
  const wait = new Promise(z => (arrive = z));
  await page.route(`**/references/${md}/file`, route => wait.then(() => route.continue()));
  await page.locator('#ref-edit').click();
  await box.waitFor();
  await page.locator('#ro-' + md).click();
  await box.fill('typed meanwhile');
  const late = page.waitForResponse(`**/references/${md}/file`);
  arrive();
  await (await late).finished();
  await page.locator('#toast:not([hidden])').getByText('Save or discard your changes first.').waitFor();
  assert.equal(await box.inputValue(), 'typed meanwhile');

  // And not by looking at another team in between
  const goTo = async (team, name) => {
    await page.evaluate(`location.hash = '#team-${team}'`);
    await page.locator('h1').getByText(name).waitFor();
  };
  await goTo(other, 'Others');
  assert.equal(await box.count(), 0);
  await goTo(id, 'Editors');
  assert.equal(await box.inputValue(), 'typed meanwhile');
  await page.locator('#ref-discard').click();

  // Markdown has its buttons; Discard changes keeps the old text
  await page.locator('#rt-' + md).click();
  await page.locator('#ref-text').fill('gone');
  assert.equal(await page.locator('.md-tool').count(), 7);
  await page.locator('#ref-discard').click();
  await page.locator('#ref-view .md').getByText('Guide').waitFor();
  assert.equal(await textOf(md), '# Guide\n');

  // The same file as a learning material. What someone else does meanwhile draws the row again, and keeps the typing.
  await page.locator('#ro-' + txt).click(); // open in References too
  await page.locator('#ref-view .plain').waitFor();
  await page.locator('#view-training').click();
  await page.locator('#ir-' + item).click();
  await page.locator(`#iv-${item}-edit`).click();
  const inRow = page.locator(`#iv-${item}-text`);
  await inRow.fill('Line\n'.repeat(60) + 'From Training');
  const scrolled = await inRow.evaluate(b => (b.scrollTop = 300));
  await ok(kim('PUT', `/items/${item}/done/${kim.me.id}`, { date: new Date().toISOString().slice(0, 10) }));
  await page.evaluate("dispatchEvent(new HashChangeEvent('hashchange'))"); // loads the page again, as polling does
  await page.locator('#prog-materials').getByText('1 of 1 completed').waitFor();
  assert.match(await inRow.inputValue(), /From Training$/);
  assert.equal(await page.evaluate('document.activeElement.id'), `iv-${item}-text`);
  assert.equal(await inRow.evaluate(b => b.scrollTop), scrolled);
  await goTo(other, 'Others');
  await goTo(id, 'Editors');
  assert.match(await inRow.inputValue(), /From Training$/);
  await page.locator('#ir-' + item).click(); // Close, which has to wait
  assert.match(await inRow.inputValue(), /From Training$/);
  await page.locator(`#iv-${item}-save`).click();
  await page.locator(`#iv-${item}-view .plain`).getByText('From Training').waitFor();
  assert.match(await textOf(txt), /From Training$/);
  await page.locator('#view-references').click();
  await page.locator('#ref-view .plain').getByText('From Training').waitFor(); // not the old text

  // The next person on this page does not get what the one before them typed
  await page.locator('#ref-edit').click();
  await box.fill('private draft');
  await page.locator('#out').click();
  await signIn(page, 'kim@x.org', 'long-password-1');
  await page.evaluate(`location.hash = '#team-${id}'`);
  await page.locator('#view-references').click();
  await page.locator('#ro-' + txt).waitFor();
  assert.equal(await box.count(), 0);
  noErrors(page);

  // A speaker reads the coach's file in both places, and has no way to edit it
  const speaker = await open();
  await signIn(speaker, 'kim@x.org', 'long-password-1');
  await speaker.locator('#view-training').click();
  await speaker.locator('#fold-materials').click(); // Kim has completed it, so it was folded away
  await speaker.locator('#ir-' + item).click();
  await speaker.locator(`#iv-${item}-view .plain`).waitFor();
  assert.equal(await speaker.locator(`#iv-${item}-edit`).count(), 0);
  await speaker.locator('#ir-' + item).click();
  assert.equal(await speaker.locator(`#iv-${item}-view`).count(), 0);
  await speaker.locator('#view-references').click();
  await speaker.locator('#ro-' + txt).click();
  await speaker.locator('#ref-view .plain').waitFor();
  assert.equal(await speaker.locator('#ref-edit').count(), 0);
  assert.equal(await speaker.locator('#rt-' + txt).count(), 0);
  noErrors(speaker);
});

test('admin: first sign-in with a temporary password, then the control panel', async () => {
  const { out } = await site.createAdmin('boss@x.org', 'Boss');
  const temp = /password: (\S+)/.exec(out.toString())[1];
  const admin = await open();
  await signIn(admin, 'boss@x.org', temp);
  await admin.getByLabel('Temporary password').fill(temp);
  await admin.getByLabel('New password', { exact: true }).fill('long-password-2');
  await admin.getByLabel('Repeat new password').fill('long-password-2');
  await admin.getByRole('button', { name: 'Save password' }).click();
  await admin.getByText('coach@x.org').first().waitFor();

  // Download backup: the page answers at once, says how far it is, and saves the file when it is ready
  let answers = [];
  await admin.route('**/api/admin/backup', async route => {
    if (!answers.length) return route.continue();
    await route.fulfill({ json: answers.length > 1 ? answers.shift() : answers[0] });
  });
  const backup = admin.locator('#backup'),
    saved = admin.waitForEvent('download');
  await backup.click();
  assert.match(await backup.textContent(), /^Preparing the backup: \d+%$/);
  assert.match((await saved).suggestedFilename(), /^debate-tracker-backup-[\d-]+\.zip$/);
  assert.equal(fs.readFileSync(await (await saved).path()).toString('latin1', 0, 2), 'PK', 'a zip');
  await admin.locator('#backup-state').getByText('The backup is ready (').waitFor();
  assert.equal(await backup.textContent(), 'Download backup');
  const again = admin.waitForEvent('download');
  await admin.locator('#backup-file').click();
  await again;
  // When it fails, the page says why, also after an admin has looked at another page
  answers = [
    { state: 'making', progress: 0 },
    { state: 'making', progress: 40 },
    { state: 'failed', error: 'The backup could not be made. database or disk is full' },
  ];
  await backup.click();
  await admin.getByText('Preparing the backup: 40%').waitFor();
  assert.equal(await backup.getAttribute('aria-disabled'), 'true');
  await admin.locator('#me').click();
  await admin.locator('#pf-name').waitFor();
  await admin.goBack();
  await admin.locator('#backup-state').getByText('The backup could not be made. database or disk is full').waitFor();
  noErrors(admin);
});

test('without signing in: the timer, then a speech that is transcribed, downloaded, shared and commented on', async () => {
  const mia = await open();
  // The site opens on the timer, and its keys work
  await mia.locator('#tm-clock').waitFor();
  await mia.keyboard.press('Space');
  await mia.locator('#tm-go').getByText('Pause').waitFor();
  assert.equal(await mia.locator('#out').isVisible(), false);

  await mia.locator('#go-upload').click();
  const form = mia.locator('#g-form');
  await form.locator('#g-send').click();
  await form.getByText('Choose a recording.').waitFor();
  await form.locator('#g-file').setInputFiles({
    name: 'speech.mp3',
    mimeType: 'audio/mpeg',
    buffer: Buffer.from('Zoos teach children.\n\nThey also save animals.'),
  });
  await form.locator('#g-name').fill('Mia');
  await form.locator('#g-title').fill('THW keep zoos');
  // Another language keeps what was typed and chosen
  await mia.locator('footer .lang label').nth(1).click();
  await mia.getByText('Prijavi se').waitFor();
  assert.equal(await form.locator('#g-title').inputValue(), 'THW keep zoos');
  await mia.locator('footer .lang label').first().click();
  await form.locator('#g-send').click();
  await mia.locator('#g-list').getByText('THW keep zoos').waitFor();
  await mia.waitForFunction(() => globalThis.document.getElementById('g-title').value === ''); // empty for the next one

  // What is typed for the next speech during an upload stays
  const held = Promise.withResolvers();
  await mia.route('**/audio', async route => {
    await held.promise;
    await route.continue();
  });
  const choose = name =>
    form.locator('#g-file').setInputFiles({ name, mimeType: 'audio/mpeg', buffer: Buffer.from('Short.') });
  await choose('first.mp3');
  await form.locator('#g-title').fill('First');
  await form.locator('#g-send').click();
  await form.getByText('Uploading…').waitFor();
  await choose('second.mp3');
  await form.locator('#g-title').fill('Second');
  held.resolve();
  await form.locator('#g-send').getByText('Upload', { exact: true }).waitFor();
  assert.equal(await form.locator('#g-title').inputValue(), 'Second');
  assert.equal(await form.locator('#g-file').evaluate(box => box.files[0].name), 'second.mp3');
  await mia.unroute('**/audio');
  await mia.locator('#g-list').getByText('THW keep zoos').click();
  await mia.getByText('They also save animals.').waitFor({ timeout: 45000 }); // it shows by itself when it is ready

  const saved = mia.waitForEvent('download');
  await mia.locator('#g-download').click();
  assert.equal((await saved).suggestedFilename(), 'THW keep zoos.txt');
  const text = fs.readFileSync(await (await saved).path(), 'utf8');
  assert.match(text, /^THW keep zoos\nMia, .*\n\nZoos teach children\.\n\nThey also save animals\.\n$/);

  await mia.locator('#g-edit').click();
  await mia.locator('#f-transcript').fill('Zoos teach every child.');
  await mia.locator('#save').click();
  await mia.getByText('Zoos teach every child.').waitFor();

  await mia.locator('#g-share').click();
  const link = await mia.locator('#g-link').inputValue();
  assert.match(link, /#shared\/speech\//);

  // A friend without an account opens the link and comments
  const friend = await open();
  await friend.goto(link);
  await friend.getByText('Zoos teach every child.').waitFor();
  await friend.locator('#v-name').fill('Pat');
  await friend.locator('#v-text').fill('Give a number.');
  await friend.locator('#v-send').click();
  await friend.locator('.visitors').getByText('Give a number.').waitFor();
  assert.equal(await friend.locator('.visitors .acts').count(), 0);
  await friend.locator('#go-upload').click();
  await friend.locator('#g-form').waitFor();
  assert.equal(await friend.locator('#g-list').count(), 0, 'only in the browser it was uploaded in');

  // Mia sees the comment and deletes it, stops sharing, and deletes the speech
  await mia.reload();
  await mia.locator('.visitors').getByText('Give a number.').waitFor();
  await mia.locator('.visitors .acts button').click();
  await mia.locator('#save').click();
  await mia.locator('.visitors').getByText('No comments yet.').waitFor();
  await mia.locator('#g-stop').click();
  await mia.locator('#save').click();
  await mia.locator('#g-share').waitFor();
  await mia.locator('#g-del').click();
  await mia.locator('#save').click();
  await mia.locator('#g-list').waitFor();
  assert.equal(await mia.locator('#g-list').getByText('THW keep zoos').count(), 0);

  // A card from an email has no menu for guests, because its reader may be signed in; the language is there
  await friend.goto(site.root + '/#confirm-abc');
  await friend.getByRole('heading', { name: 'Confirm your email' }).waitFor();
  assert.equal(await friend.locator('#go-upload').isVisible(), false);
  assert.equal(await friend.locator('footer .lang').isVisible(), true);

  // The logo leads back to the timer
  await mia.locator('#brand').click();
  await mia.locator('#tm-clock').waitFor();
  noErrors(mia);
  noErrors(friend);
});

test('admin: backup and the speeches of guests have sections of their own', async () => {
  const guest = site.client(),
    { id } = await ok(guest('POST', '/guest/speeches', { language: '', title: 'THW test the panel' }));
  await ok(guest('PUT', `/guest/speeches/${id}/audio`, Buffer.from('Old guest text')));
  await until(async () => (await ok(guest('GET', '/guest/speeches'))).speeches[0].status === 'done', 'The transcript');
  const boss = await open();
  await signIn(boss, 'boss@x.org', 'long-password-2');
  const part = name => boss.locator('.panel > section', { has: boss.getByRole('heading', { name, exact: true }) });
  await part('Backup').locator('#backup').waitFor();
  assert.equal(await part('People').locator('#backup').count(), 0);
  const speeches = part('Guest speeches');
  await speeches.getByText('THW test the panel').waitFor();
  // A slow answer does not take the place of another dialog
  const slow = Promise.withResolvers();
  await boss.route('**/api/speeches/*', async route => {
    await slow.promise;
    await route.continue();
  });
  await speeches.locator('#gs-open-' + id).click();
  await boss.locator('#add-user').click();
  await boss.locator('#f-name').fill('Someone');
  const answer = boss.waitForResponse('**/api/speeches/*');
  slow.resolve();
  await (await answer).finished();
  await boss.waitForTimeout(100);
  assert.equal(await boss.locator('#f-name').inputValue(), 'Someone');
  await boss.locator('#cancel').click();
  await boss.unroute('**/api/speeches/*');
  await speeches.locator('#gs-open-' + id).click();
  await boss.locator('#dlg').getByText('Old guest text').waitFor();
  await boss.locator('#save').click();
  await speeches.locator('#gs-old').click();
  await boss.locator('#f-before').fill('2020-01-01');
  await boss.locator('#save').click();
  await boss.locator('#toast').getByText('Deleted: 0').waitFor();
  await speeches.locator('#gs-del-' + id).click();
  await boss.locator('#save').click();
  await speeches.getByText('THW test the panel').waitFor({ state: 'detached' });
  noErrors(boss);
});

test('Upload speech and Timer always have the same size, and Start is above the options', async () => {
  const page = await open();
  await signIn(page, 'coach@x.org', 'long-password-1');
  const box = id => page.locator(id).boundingBox();
  for (const [width, height] of [
    [1280, 900],
    [700, 900],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height });
    for (const tab of ['upload', 'timer', 'training']) {
      await page.locator('#view-' + tab).click();
      // Both in one go, because the page may be scrolling
      const [a, b] = await page.locator('.fixed').evaluateAll(all => all.map(e => e.getBoundingClientRect().toJSON()));
      assert.deepEqual([a.y, a.height], [b.y, b.height], `${tab} at ${width}`);
      assert.ok(Math.abs(a.width - b.width) < 1, `${tab} at ${width}: ${a.width} and ${b.width}`);
      const cut = await page.locator('.fixed').evaluateAll(all => all.some(e => e.scrollWidth > e.clientWidth));
      assert.equal(cut, false, `the text fits at ${width}`);
    }
  }
  // On a phone, opening the Timer brings the clock and Start into view, and Upload speech its form; on a computer the page
  // stays where it is
  const top = () => page.evaluate(() => globalThis.scrollY);
  for (const [width, height, moves] of [
    [390, 664, true],
    [1280, 700, false],
  ]) {
    await page.setViewportSize({ width, height });
    await page.locator('#view-training').click();
    await page.evaluate(() => globalThis.scrollTo(0, 0));
    await page.locator('#view-upload').click();
    await page.waitForTimeout(1000); // it scrolls smoothly
    assert.equal((await top()) > 0, moves, `upload at ${width}`);
    const file = await box('#up-file');
    assert.ok(file.y >= 0 && file.y + file.height <= height, `the file from ${file.y} at ${width}`);
    assert.ok((await box('#up-about')).y > (await box('#up-send')).y, 'the explanation is below the form');
    await page.locator('#view-training').click();
    await page.evaluate(() => globalThis.scrollTo(0, 0));
    await page.locator('#view-timer').click();
    await page.waitForTimeout(1000); // it scrolls smoothly
    assert.equal((await top()) > 0, moves, `at ${width}`);
    if (!moves) continue;
    const [clock, go] = [await box('#tm-box'), await box('#tm-go')];
    assert.ok(clock.y >= 16 && go.y + go.height <= height, `from ${clock.y} to ${go.y + go.height}`);
  }

  const guest = await open();
  await guest.setViewportSize({ width: 390, height: 664 }); // a phone, without the browser's own bars
  const start = await guest.locator('#tm-go').boundingBox();
  assert.ok(start.y + start.height <= 664, `Start ends at ${start.y + start.height}`);
  assert.ok(start.y < (await guest.locator('#tm-format').boundingBox()).y);

  // A short recording has no progress to show until it is done
  await guest.locator('#go-upload').click();
  const sendAt = await guest.locator('#g-send').boundingBox();
  assert.ok((await guest.locator('#g-about').boundingBox()).y > sendAt.y, 'the explanation is below the form');
  await guest
    .locator('#g-file')
    .setInputFiles({ name: 'a.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('short one') });
  await guest.locator('#g-send').click();
  await guest.locator('#g-list').getByText('Transcribing…', { exact: true }).waitFor();
  noErrors(page);
  noErrors(guest);
});

test('Chrome can install the site as an app', async () => {
  const page = await open(),
    chrome = await page.context().newCDPSession(page);
  const { url, errors, data } = await chrome.send('Page.getAppManifest');
  assert.match(url, /\/app\.webmanifest/);
  assert.deepEqual(errors, []);
  assert.equal(JSON.parse(data).display, 'standalone');
  const { installabilityErrors } = await chrome.send('Page.getInstallabilityErrors');
  // The test's windows are private ones, where nothing can be installed
  assert.deepEqual(
    installabilityErrors.map(e => e.errorId).filter(e => e !== 'in-incognito'),
    [],
  );
  noErrors(page);
});

test('without signing in: during a long upload the page says that it is still sending', async () => {
  const page = await open();
  await page.clock.install();
  await page.goto(site.root + '/#transcribe');
  await page.reload();
  const held = Promise.withResolvers();
  await page.route('**/audio', async route => {
    await held.promise;
    await route.continue();
  });
  await page
    .locator('#g-file')
    .setInputFiles({ name: 'a.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('Long upload.') });
  const sent = page.waitForRequest('**/audio');
  await page.locator('#g-send').click();
  await sent;
  let signs = 0;
  page.on('request', r => (signs += r.url().endsWith('/sending')));
  await page.clock.runFor(41000);
  await until(() => signs === 2, 'Two signs');
  held.resolve();
  await page.locator('#g-send').getByText('Upload', { exact: true }).waitFor();
  await page.clock.runFor(41000);
  assert.equal(signs, 2, 'none after the upload');
  noErrors(page);
});

test('downloading speeches as Markdown: a speaker their own, a coach per pupil and per tournament', async () => {
  const coach = await signUp('dcoach', 'coach'),
    [una, vid] = [await signUp('una', 'speaker'), await signUp('vid', 'speaker')],
    { id: team } = await ok(coach('POST', '/teams', { name: 'Owls', emails: ['una@x.org', 'vid@x.org'] }));
  const speak = async (who, details, text) => {
    const { id } = await ok(who('POST', `/teams/${team}/speeches`, { language: '', ...details }));
    await ok(who('PUT', `/speeches/${id}/audio`, Buffer.from(text)));
    return id;
  };
  const full = {
    tournament: 'Open: A/B',
    tdate: '2026-03-01',
    round: '3',
    position: 'PM',
    result: '1',
    points: 77,
    motion: 'THW download',
  };
  const first = await speak(una, full, 'Una speaks.');
  await speak(una, {}, 'Una practises.');
  await speak(vid, { ...full, round: 'QF', result: 'advanced', points: '' }, 'Vid speaks.');
  await until(async () => (await ok(coach('GET', `/teams/${team}/speeches`))).speeches.every(s => s.status === 'done'));
  await ok(coach('PATCH', '/speeches/' + first, { coach: 'Good start.' }));
  await ok(coach('POST', `/speeches/${first}/comments`, { text: 'Slower here.', paragraph: 0 }));

  // Fills in the dialog, and gives the name and contents of what was saved
  const download = async (page, choices) => {
    await page.locator('#talk-download').click();
    const { type, ...lists } = choices;
    if (type) await page.locator('#f-type').getByText(type, { exact: true }).click();
    for (const [name, value] of Object.entries(lists)) await page.locator('#f-' + name).selectOption(value);
    const saved = page.waitForEvent('download');
    await page.locator('#save').click();
    const file = await saved;
    await page.locator('#dlg').waitFor({ state: 'hidden' });
    return [file.suggestedFilename(), fs.readFileSync(await file.path(), 'utf8')];
  };

  const page = await open();
  await signIn(page, 'una@x.org', 'long-password-1');
  await page.locator('#view-speeches').click();
  assert.equal(await page.locator('#talk-download').textContent(), 'Download my speeches');
  let [name, text] = await download(page, { files: 'one', comments: 'yes' });
  assert.match(name, /^Speeches - una - \d{4}-\d\d-\d\d\.md$/);
  assert.equal(
    text,
    `**Motion:** THW download

**Position:** PM

**Result:** 1st place

**Speaker points:** 77

**Tournament name:** Open: A/B

**Round:** 3

**Tournament date:** 1 Mar 2026

**Speech transcript:**

Una speaks.

**Coach comments:**

Good start.

- “Una speaks.”: Slower here.

---

**Speech transcript:**

Una practises.
`,
  );
  const [, md] = await download(page, { files: 'one' });
  [name, text] = await download(page, { type: '.txt', files: 'one' });
  assert.match(name, /\.txt$/);
  assert.equal(text, md.replaceAll('**', ''), 'the same as plain text');
  [, text] = await download(page, { type: '.txt', files: 'tournaments' });
  assert.ok(text.includes('2026-03-01 Open AB.txt') && !text.includes('.md') && !text.includes('**'));
  [, text] = await download(page, { files: 'one', comments: 'no' });
  assert.doesNotMatch(text, /Coach comments|Slower here|Good start/);
  [name, text] = await download(page, { files: 'tournaments' });
  assert.match(name, /\.zip$/);
  for (const part of ['2026-03-01 Open AB.md', 'Practice no tournament.md', 'Una practises.'] /* not compressed */)
    assert.ok(text.includes(part), part);

  // Cancelled while the server has not answered yet: nothing is saved, and the next dialog does not have to wait
  let release, asked;
  const held = new Promise(resolve => (release = resolve)),
    arrived = new Promise(resolve => (asked = resolve)),
    savedFiles = [];
  page.on('download', file => savedFiles.push(file.suggestedFilename()));
  await page.route('**/speeches/texts/*', async route => {
    asked();
    await held;
    await route.continue();
  });
  await page.locator('#talk-download').click();
  await page.locator('#save').click();
  await arrived;
  await page.locator('#cancel').click();
  await page.locator('#talk-download').click();
  assert.equal(await page.locator('#save').isEnabled(), true);
  const answered = page.waitForResponse('**/speeches/texts/*');
  release();
  await (await answered).finished();
  await page.unroute('**/speeches/texts/*');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#dlg').isVisible(), true, 'the new dialog stays');
  await page.locator('#f-type').getByText('.txt', { exact: true }).click();
  const wantedFile = page.waitForEvent('download');
  await page.locator('#save').click();
  await wantedFile;
  assert.equal(savedFiles.length, 1, savedFiles.join());
  assert.match(savedFiles[0], /\.txt$/);
  // The choice between .md and .txt has a border; the comment buttons of a speech on a phone have none
  await page.locator('#cancel').waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 390, height: 800 });
  // Opening a speech with new feedback marks it as seen. That answer is held back until its comments are open.
  let answer;
  const slow = new Promise(resolve => (answer = resolve));
  await page.route('**/seen', async route => {
    await slow;
    await route.continue();
  });
  await page.locator('#recent-' + first).click();
  const comments = page.locator('.read .toggle').first();
  await comments.waitFor();
  assert.equal(await comments.evaluate(b => b.ownerDocument.defaultView.getComputedStyle(b).borderTopWidth), '0px');
  await comments.click();
  const button = await comments.elementHandle(),
    counted = page.waitForResponse('**/api/me');
  answer();
  await counted;
  await page.waitForLoadState('networkidle');
  assert.equal(await button.evaluate(b => b.isConnected), true, 'the speech was not drawn again');
  assert.equal(await page.locator('.read aside.open').count(), 1);
  // A new comment does draw it again, and the open comments stay open
  await ok(coach('POST', `/speeches/${first}/comments`, { text: 'And louder.', paragraph: 0 }));
  await page.evaluate("dispatchEvent(new HashChangeEvent('hashchange'))");
  await page.getByText('And louder.').waitFor();
  assert.equal(await page.locator('.read aside.open').count(), 1);
  noErrors(page);

  const boss = await open();
  await signIn(boss, 'dcoach@x.org', 'long-password-1');
  await boss.locator('#view-speeches').click();
  [name, text] = await download(boss, { files: 'one' });
  assert.match(name, /^Speeches - Owls - /);
  assert.equal(text.match(/^\*\*Speaker name:\*\* (una|vid)$/gm).length, 3);
  assert.ok(text.startsWith('**Speaker name:** una\n\n**Motion:**'));
  assert.ok(text.includes('**Result:** Advanced'));
  [, text] = await download(boss, { files: 'pupils' });
  assert.ok(text.includes('una.md') && text.includes('vid.md'));
  [name, text] = await download(boss, { who: String(vid.id), files: 'one' });
  assert.match(name, /^Speeches - vid - /);
  assert.ok(text.includes('Vid speaks.') && !text.includes('Una'));
  // A file for each pupil is only for everyone
  await boss.locator('#talk-download').click();
  await boss.locator('#f-files').selectOption('pupils');
  await boss.locator('#f-who').selectOption(String(vid.id));
  assert.equal(await boss.locator('#f-files').inputValue(), 'one');
  assert.equal(await boss.locator('#f-files option[value=pupils]').evaluate(o => o.disabled), true);
  noErrors(boss);
});

test('speaker points are asked only for rounds 1 to 9, and a cancelled dialog does nothing afterwards', async () => {
  const coach = await signUp('kcoach', 'coach');
  await signUp('ivo', 'speaker');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'Hawks', emails: ['ivo@x.org'] }));
  const page = await open();
  await signIn(page, 'ivo@x.org', 'long-password-1');

  await page.locator('#view-upload').click();
  const points = page.locator('#d-points'),
    round = page.locator('#d-round');
  await points.fill('77');
  await round.selectOption('QF');
  assert.equal(await points.isVisible(), false);
  await round.selectOption('3');
  assert.equal(await points.isVisible(), true);
  assert.equal(await points.inputValue(), '77', 'what was typed is still there');

  // Holds back the answers from one address until let go. arrived: a request is waiting.
  const hold = async address => {
    const letGo = Promise.withResolvers(),
      arrived = Promise.withResolvers();
    await page.route(address, async route => {
      arrived.resolve();
      await letGo.promise;
      await route.continue();
    });
    return {
      arrived: arrived.promise,
      release: async () => {
        const answer = page.waitForResponse(address);
        letGo.resolve();
        await (await answer).finished();
        await page.waitForTimeout(300);
        await page.unroute(address);
      },
    };
  };
  const dialogStays = async () => {
    assert.equal(await page.locator('#dlg').isVisible(), true, 'the next dialog stays open');
    assert.equal(await page.locator('#err').textContent(), '');
  };

  // A file whose upload is cancelled is not added
  await page.locator('#view-references').click();
  const file = await hold('**/api/ref-files*');
  await page.locator('#add-ref').click();
  await page
    .locator('#r-file')
    .setInputFiles({ name: 'Notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# Hi') });
  await page.locator('#save').click();
  await file.arrived;
  await page.locator('#cancel').click();
  await page.locator('#add-ref').click();
  await file.release();
  await dialogStays();
  assert.equal((await ok(coach('GET', `/teams/${team}/references`))).refs.length, 0);
  await page.locator('#cancel').click();

  // Choosing a Debate Directory record: a late answer does not close the next dialog
  // (Debate Directory is off in these tests, so the page is told that it found nobody.)
  await page.route(`**/api/teams/${team}`, async route => {
    const answer = await route.fetch(),
      data = await answer.json();
    await route.fulfill({ json: { ...data, records: { [data.speakers[0].id]: { status: 'none' } } } });
  });
  await page.reload();
  await page.locator('#view-record').click();
  const choose = page.locator('#record').getByText('Find profile');
  const choice = await hold('**/api/users/*/directory');
  await choose.click();
  await page.locator('#dir-auto').click();
  await choice.arrived;
  await page.locator('#cancel').click();
  await choose.click();
  await choice.release();
  await dialogStays();
  await page.locator('#dir-auto').click();
  await page.locator('#dlg').waitFor({ state: 'hidden' });
  noErrors(page);
  // The page goes on looking for changes; a request caught half way when the site stops would fail the whole file
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('Back, reload and links keep the place, and the site opens where it was left', async () => {
  const coach = await signUp('nav-coach', 'coach'),
    pupil = await signUp('nav-pupil', 'speaker');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'Navigators', emails: [pupil.me.email] }));
  const speech = site.addSpeech(pupil.id, {
    transcript: 'The words of round two.',
    tournament: 'City Open',
    tournament_date: '2026-03-01',
    round: '2',
  });

  // A link to a speech leads there after signing in
  const page = await open(`/#team-${team}/speeches/${speech}`);
  await signInHere(page, pupil);
  const text = page.getByText('The words of round two.');
  await text.waitFor();
  await page.reload();
  await text.waitFor();

  // The tabs, the tournament and the speech are steps that Back goes through
  await page.locator('#view-training').click();
  await page.locator('#list-debates').waitFor();
  await page.locator('#view-speeches').click();
  await page.locator('#tour-0').click();
  await page.locator('#round-' + speech).click();
  await text.waitFor();
  await page.goBack();
  await page.locator('#round-' + speech).waitFor();
  assert.equal(await text.count(), 0);
  await page.goBack();
  await page.locator('#tour-0').waitFor();
  await page.goBack();
  await page.locator('#list-debates').waitFor();
  assert.match(page.url(), new RegExp(`#team-${team}/training$`));
  await page.goForward();
  await page.locator('#tour-0').waitFor();

  // Without an address the site opens where it was left
  await page.goto(site.root + '/#profile');
  await page.getByRole('heading', { name: 'Your profile' }).waitFor();
  await page.goto(site.root + '/');
  await page.locator('#tour-0').waitFor();
  assert.match(page.url(), new RegExp(`#team-${team}/speeches$`));

  // A speech that is not there shows the list, and the address follows
  await page.evaluate(`location.hash = '#team-${team}/speeches/999999'`);
  await page.locator('#tour-0').waitFor();
  await page.waitForURL(new RegExp(`#team-${team}/speeches$`));
  noErrors(page);
});

test('speech homework: the coach sets it for everyone, and a pupil ticks it', async () => {
  const coach = await signUp('hw-coach', 'coach'),
    pupil = await signUp('hw-ana', 'speaker'),
    second = await signUp('hw-ben', 'speaker');
  const { id: team } = await ok(
    coach('POST', '/teams', { name: 'Homework', emails: [pupil.me.email, second.me.email] }),
  );
  const page = await open(`/#team-${team}/training`);
  await signInHere(page, coach);
  await page.locator('#add-homework').click();
  await page.locator('#f-motion').fill('This house would ban zoos');
  await page.locator('#save').click();
  await page.locator('#err').getByText('Choose at least one pupil.').waitFor();
  await page.locator('#f-pupils-all').check();
  await page.locator('#save').click();
  await page.locator('#list-homework').getByText('Done by 0 of 2').waitFor();

  const ana = await open(`/#team-${team}/training`);
  await signInHere(ana, pupil);
  await ana.locator('#list-homework input[type=checkbox]').check();
  await ana.locator('#toast').getByText('Marked as done for you.').waitFor();
  await ana.locator('#list-homework li.done').count();
  if (process.env.SHOTS) {
    await page.reload();
    await page.locator('#list-homework').getByText('Done by 1 of 2').click();
    await page.screenshot({ path: process.env.SHOTS + '/homework-wide.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: process.env.SHOTS + '/homework-phone.png', fullPage: true });
    await page.locator('#add-homework').click();
    await page.screenshot({ path: process.env.SHOTS + '/homework-dialog.png' });
  }
  noErrors(page);
  noErrors(ana);
});

test('a speech is logged without a recording, and gets one later', async () => {
  const pupil = await signUp('log-ana', 'speaker'),
    coach = await signUp('log-coach', 'coach');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'Loggers', emails: [pupil.me.email] }));
  const page = await open(`/#team-${team}/upload`);
  await signInHere(page, pupil);
  await page.locator('#up-send').getByText('Save without recording').click();
  await page.locator('#up-err').getByText('Fill in the motion').waitFor();
  await page.locator('#d-motion').fill('This house would log rounds');
  await page.locator('#up-send').click();
  await page.locator('#toast').getByText('Saved without a recording.').waitFor();
  await page.locator('[id^=recent-]').first().click();
  await page.getByText('No recording', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Edit transcript' }).count(), 0);

  await page.getByRole('button', { name: 'Add recording' }).click();
  await page.locator('#save').click();
  await page.locator('#err').getByText('Choose a recording.').waitFor();
  await page.locator('#f-file').setInputFiles({
    name: 'late.mp3',
    mimeType: 'audio/mpeg',
    buffer: Buffer.from('Better late than never.'),
  });
  // The button counts how much of the file has been sent
  const seen = page.evaluate(
    () =>
      new Promise(resolve => {
        const button = globalThis.document.getElementById('save'),
          texts = [];
        new globalThis.MutationObserver(() => texts.push(button.textContent) && resolve(texts)).observe(button, {
          childList: true,
        });
      }),
  );
  await page.locator('#save').click();
  assert.match((await seen).join(), /Uploading…/);
  await page.getByText('Better late than never.').waitFor({ timeout: 45000 });
  noErrors(page);
});

test('an open speech: deleting it, feedback while on another tab, and a cancelled upload', async () => {
  const pupil = await signUp('open-ana', 'speaker'),
    coach = await signUp('open-coach', 'coach');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'Openers', emails: [pupil.me.email] }));
  const add = round =>
    site.addSpeech(pupil.id, {
      tournament: 'City Open',
      tournament_date: '2026-03-01',
      round,
      transcript: 'T' + round,
    });
  const first = add('1'),
    second = add('2');
  const fresh = async () => (await ok(pupil('GET', '/me'))).teams[0].fresh;
  const page = await open(`/#team-${team}/speeches/${first}`);
  await signInHere(page, pupil);
  await page.getByText('T1', { exact: true }).waitFor();

  // Feedback that arrives while the reader is on another tab stays new until they look at the speech
  await page.locator('#view-upload').click();
  await page.locator('#up-send').waitFor();
  await ok(coach('PATCH', '/speeches/' + first, { coach: 'Slower.' }));
  const looked = page.waitForResponse(r => r.url().endsWith(`/teams/${team}/speeches`));
  await page.evaluate("dispatchEvent(new HashChangeEvent('hashchange'))"); // loads the page again, as polling does
  await looked;
  await page.waitForLoadState('networkidle');
  assert.equal(await fresh(), 1);
  await page.goBack();
  await page.getByText('Slower.').waitFor();
  await until(async () => (await fresh()) === 0, 'Marking it as seen');

  // Cancel an upload, then open another dialog: the old upload leaves its button alone
  const { id: third } = await ok(pupil('POST', `/teams/${team}/speeches`, { recording: false, round: '3' }));
  await page.goto(page.url().replace(/#.*/, `#team-${team}/speeches/${third}`));
  await page.reload();
  await page.evaluate(() => {
    globalThis.XMLHttpRequest.prototype.send = function () {
      globalThis.held = this;
    };
  });
  await page.getByRole('button', { name: 'Add recording' }).click();
  await page.locator('#f-file').setInputFiles({ name: 'a.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('x') });
  await page.locator('#save').click();
  await page.waitForFunction('!!globalThis.held');
  await page.locator('#cancel').click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  const before = await page.locator('#save').textContent();
  await page.evaluate('globalThis.held.upload.onprogress({ lengthComputable: true, loaded: 45, total: 100 })');
  assert.equal(await page.locator('#save').textContent(), before);
  await page.locator('#cancel').click();

  // Deleting a speech leads back to its tournament
  await page.goto(page.url().replace(/#.*/, `#team-${team}/speeches/${second}`));
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.locator('#save').click();
  await page.locator('#round-' + first).waitFor();
  await page.waitForLoadState('networkidle');
  assert.equal(await page.locator('#round-' + first).count(), 1);
  assert.match(page.url(), /speeches\/t\//);
  noErrors(page);
});

test('switching the language does not move anything in the menu', async () => {
  const coach = await signUp('wide-coach', 'coach');
  const page = await open();
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, coach.me.email, coach.password);
  await page.locator('#me').waitFor();
  const seen = [];
  for (const i of [0, 1, 2]) {
    await page.locator('.lang label').nth(i).click();
    await page.waitForLoadState('networkidle');
    seen.push(
      await page
        .locator('#nav .rest > :visible, #nav')
        .evaluateAll(all => all.map(e => [e.offsetWidth, e.offsetHeight].join('x')).join(' ')),
    );
  }
  assert.deepEqual(seen, [seen[0], seen[0], seen[0]]);
  noErrors(page);
});

test('the admin puts the Training tab in order, and teams follow', async () => {
  const coach = await signUp('order-coach', 'coach'),
    boss = await site.admin();
  await signUp('order-ana', 'speaker');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'Orderly', emails: ['order-ana@x.org'] }));
  await ok(boss('PUT', '/me/tutorial', { seen: 2 }));
  const admin = await open('/#admin');
  await signInHere(admin, boss);
  await admin.locator('#sec-up-skills').click();
  await admin.locator('#sec-up-skills:focus').waitFor();
  await admin.locator('#sections-unsaved').waitFor();
  // Left without saving: the panel shows the order that is in force again
  await admin.evaluate("location.hash = '#profile'");
  await admin.locator('#ad-sections').waitFor({ state: 'detached' });
  await admin.evaluate("location.hash = '#admin'");
  await admin.locator('#ad-sections').waitFor();
  assert.equal(await admin.locator('#sections-unsaved').count(), 0);
  assert.equal((await admin.locator('#ad-sections tbody tr').last().textContent()).includes('Skills'), true);
  await admin.locator('#sec-up-skills').click();
  await admin.locator('#sec-up-skills:focus').waitFor();
  await admin.locator('#save-sections').click();
  await admin.getByRole('button', { name: 'Every team now' }).click();
  await admin.locator('#save').click();
  await admin.locator('#dlg').waitFor({ state: 'hidden' });

  const page = await open(`/#team-${team}/training`);
  await signInHere(page, coach);
  await page.locator('#bench').waitFor();
  // Skills moved up by one: before the learning materials
  const headings = await page.locator('#lists > section h2, #heads h3:first-child').allTextContents();
  assert.deepEqual(headings.slice(-3), ['Debates to watch', 'Skills', 'Learning materials']);
  noErrors(page);
  noErrors(admin);
  await ok(
    boss('PUT', '/admin/sections', { sections: ['due', 'homework', 'debates', 'materials', 'skills'], everyone: true }),
  );
});

test('a speaker sees only what is left of a list until they unfold it, and a coach sees all of it', async () => {
  const coach = await signUp('fold-coach', 'coach'),
    ana = await signUp('fold-ana', 'speaker');
  const { id: team } = await ok(coach('POST', '/teams', { name: 'Folders', emails: ['fold-ana@x.org'] }));
  const add = motion => ok(coach('POST', '/items', { teams: [team], kind: 'debate', link: 'youtu.be/a', motion }));
  await add('Seen already');
  await add('Still to see');
  const { debates } = await ok(coach('GET', '/teams/' + team));
  const seen = debates.find(d => d.motion === 'Seen already').id;
  await ok(ana('PUT', `/items/${seen}/done/${ana.id}`, { date: '2026-03-01' }));

  const page = await open(`/#team-${team}/training`);
  await signInHere(page, ana);
  const list = page.locator('#list-debates');
  await list.getByText('Still to see').waitFor();
  assert.equal(await list.getByText('Seen already').count(), 0);
  assert.equal(await page.locator('#tabs-debates').isVisible(), false);
  await page.locator('#fold-debates').click();
  await list.getByText('Seen already').waitFor();
  assert.equal(await page.locator('#tabs-debates').isVisible(), true);
  await page.reload();
  await list.getByText('Seen already').waitFor(); // the account remembers it

  // A filter chosen while unfolded does not strip the rows of a folded list
  await page.locator('#tabs-debates button[data-filter=done]').click();
  await page.locator('#fold-debates').click();
  await list.getByText('Still to see').waitFor();
  assert.equal(await list.locator('input[type=checkbox]').count(), 1);
  await page.locator('#fold-debates').click();

  const other = await open(`/#team-${team}/training`);
  await signInHere(other, coach);
  await other.locator('#list-debates').getByText('Seen already').waitFor();
  assert.equal(await other.locator('#fold-debates').count(), 0);
  // The panel is inside the lists' <main>, and must not pick up their grey text and lines
  const skillText = () =>
    other.locator('#skills li.none').evaluate(e => e.ownerDocument.defaultView.getComputedStyle(e).color);
  assert.notEqual(await skillText(), 'rgb(68, 68, 68)');
  assert.equal(
    await skillText(),
    await other.locator('#bench').evaluate(e => e.ownerDocument.defaultView.getComputedStyle(e).color),
  );
  noErrors(page);
  noErrors(other);
});

test('speech homework has a shortcut that fills in the upload form', async () => {
  const coach = await signUp('short-coach', 'coach'),
    ana = await signUp('short-ana', 'speaker'),
    ben = await signUp('short-ben', 'speaker');
  const { id: team } = await ok(
    coach('POST', '/teams', { name: 'Shortcuts', emails: ['short-ana@x.org', 'short-ben@x.org'] }),
  );
  await ok(coach('POST', `/teams/${team}/homework`, { motion: 'THW tax sugar', pupils: [ben.id] }));
  const filled = async page => {
    await page.locator('#list-homework .upload-it').click();
    await page.waitForFunction(() => globalThis.document.getElementById('d-motion')?.value === 'THW tax sugar');
    assert.equal(await page.locator('#view-upload').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#d-tournament').inputValue(), 'Homework speeches');
    assert.equal(await page.locator('#d-tdate').inputValue(), new Date().toLocaleDateString('sv'));
  };

  // A coach gets the pupil who has to do it chosen as well
  const boss = await open(`/#team-${team}/training`);
  await signInHere(boss, coach);
  await filled(boss);
  assert.equal(await boss.locator('#up-user').inputValue(), String(ben.id));

  // A partner who was not asked has no shortcut; the pupil does, until the speech is saved
  const other = await open(`/#team-${team}/training`);
  await signInHere(other, ana);
  await other.locator('#list-homework li').getByText('THW tax sugar').waitFor();
  assert.equal(await other.locator('#list-homework .upload-it').count(), 0);
  const page = await open(`/#team-${team}/training`);
  await signInHere(page, ben);
  await filled(page);
  await page.locator('#up-send').click();
  await page.locator('#toast').getByText('Saved without a recording.').waitFor();
  await page.locator('#view-training').click();
  await page.locator('#list-homework li.done').waitFor();
  assert.equal(await page.locator('#list-homework .upload-it').count(), 0);

  // One tournament for all homework, whatever the day, under the same name in the database and in the reader's language
  await ok(
    ben('POST', `/teams/${team}/speeches`, {
      recording: false,
      motion: 'THW ban zoos',
      tournament: 'Homework speeches',
      tdate: '2026-03-01',
    }),
  );
  await page.locator('#view-speeches').click();
  await page.locator('#speeches .tours').getByText('2 speeches').waitFor();
  assert.equal(await page.locator('#speeches .tours li').count(), 1);
  await page.locator('footer .lang label').nth(1).click();
  await page.locator('#speeches .tours').getByText('Domaći govori').waitFor();
  // The list shows no date for it, and the Motions tab has the translated name too
  assert.equal(await page.locator('#speeches .tours span').textContent(), '');
  await page.locator('#view-motions').click();
  await page.locator('#m-origin').selectOption('speeches');
  await page.locator('#m-q').fill('domaći');
  await page.locator('#m-list').getByText('Domaći govori').first().waitFor();
  // A name typed in Serbian is kept as the same tournament
  await page.locator('#view-upload').click();
  await page.locator('#d-tournament').fill('domaći govori');
  await page.locator('#d-motion').fill('THW keep zoos');
  await page.locator('#up-send').click();
  await page.locator('#speeches .tours').getByText('3 govora').waitFor();
  const { speeches } = await ok(ben('GET', `/teams/${team}/speeches`));
  assert.deepEqual([...new Set(speeches.map(s => s.tournament))], ['Homework speeches']);
  await page.locator('footer .lang label').first().click();
  noErrors(boss);
  noErrors(other);
  noErrors(page);
});
