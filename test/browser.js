'use strict';
// Run with: npm run test:browser. Opens the site in a real browser (Chromium, through Playwright) and goes through
// the main tasks the way people do them: sign in, create a team, add and tick a debate, upload a speech, comment on it,
// open the calendar, and the admin's first sign-in. Any error in the page fails the test.
// Uses a temporary database and a stand-in for the speech model, never your real data.
// If Playwright cannot find its browser, run: npx playwright install chromium
const { sharedSite, tempDir, removeDir } = require('./helpers');
const { transcriber } = require('./stand-ins/transcriber');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const dir = tempDir('browser'),
  site = sharedSite(transcriber(dir, 2000)); // 2 seconds, so the test opens the speech before it is ready
let browser;
test.before(async () => {
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
});
test.after(async () => {
  await browser?.close();
  removeDir(dir);
});

// A new browser window, in English, that fails the test on any error in the page
async function open() {
  const context = await browser.newContext({ locale: 'en-GB' }),
    page = await context.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  // The browser also logs answers such as 401 before sign-in; those are expected, so only script errors count
  page.on(
    'console',
    m => m.type() === 'error' && !/^Failed to load resource/.test(m.text()) && page.errors.push(m.text()),
  );
  await page.goto(site.root);
  return page;
}
async function signIn(page, email, password) {
  await page.locator('#u').fill(email);
  await page.locator('#p').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
const noErrors = page => assert.deepEqual(page.errors, []);

test('coach and speaker: team, debate, speech, comment and calendar', async () => {
  await site.signUp('coach', 'coach');
  await site.signUp('ana', 'speaker');
  await site.signUp('ben', 'speaker');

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
  await coach.locator('#view-training').click();
  await coach.locator('#add-debates').click();
  await coach.locator('#f-link').fill('youtube.com/watch?v=abc');
  await coach.locator('#f-motion').fill('This house would ban homework');
  await coach.locator('#save').click();
  await coach.locator('#list-debates').getByText('This house would ban homework').waitFor();

  // A speaker ticks it off, and it stays ticked after a reload
  const ana = await open();
  await signIn(ana, 'ana@x.org', 'long-password-1');
  await ana.locator('#view-training').click();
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
