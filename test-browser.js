'use strict';
// Run with: npm run test:browser. Opens the site in a real browser (Chromium, through Playwright) and goes through
// the main tasks the way people do them: sign in, create a team, add and tick a debate, upload a speech, comment on it,
// open the calendar, and the admin's first sign-in. Any error in the page fails the test.
// Uses a temporary database and a stand-in for the speech model, never your real data.
// If Playwright cannot find its browser, run: npx playwright install chromium
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { chromium } = require('playwright');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'debate-browser-')),
  PORT = 7900 + (process.pid % 1000),
  site = `http://127.0.0.1:${PORT}`;
// "Transcribes" a recording by repeating its text. It takes 2 seconds, so the test opens the speech before it is ready.
const fake = path.join(dir, 'python');
fs.writeFileSync(
  fake,
  `#!${process.execPath}
const a = process.argv.slice(3); if (a[0] === '--check') process.exit(0);
const t = require('fs').readFileSync(a[0], 'utf8');
setTimeout(() => console.log(JSON.stringify({ text: t, language: a[1] || 'en', seconds: 60 })), 2000);
`,
  { mode: 0o755 },
);
const env = {
  ...process.env,
  DATA_DIR: dir,
  BACKUP_DIR: path.join(dir, 'backups'),
  PORT,
  HOST: '127.0.0.1',
  NODE_NO_WARNINGS: '1',
  BACKUP: 'off',
  DIRECTORY: 'off',
  TRANSCRIBE: 'on',
  TRANSCRIBE_PYTHON: fake,
};
let server, browser;
test.before(async () => {
  server = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => server.stdout.once('data', r));
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
});
test.after(async () => {
  await browser?.close();
  server?.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});

const signup = (name, role) =>
  fetch(`${site}/api/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email: `${name}@x.org`, role, password: 'long-password-1', lang: 'en' }),
  }).then(r => assert.equal(r.status, 200));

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
  await page.goto(site);
  return page;
}
async function signIn(page, email, password) {
  await page.locator('#u').fill(email);
  await page.locator('#p').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
const noErrors = page => assert.deepEqual(page.errors, []);

test('coach and speaker: team, debate, speech, comment and calendar', async () => {
  await signup('coach', 'coach');
  await signup('ana', 'speaker');
  await signup('ben', 'speaker');

  // The coach creates a team and adds a debate
  const coach = await open();
  await signIn(coach, 'coach@x.org', 'long-password-1');
  await coach.locator('#first-team').click();
  await coach.locator('#f-name').fill('Lions');
  await coach.locator('#f-email1').fill('ana@x.org');
  await coach.locator('#f-email2').fill('ben@x.org');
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
  const out = execFileSync(process.execPath, ['create-admin.js', 'boss@x.org', 'Boss'], { cwd: __dirname, env });
  const temp = /password: (\S+)/.exec(out.toString())[1];
  const admin = await open();
  await signIn(admin, 'boss@x.org', temp);
  await admin.getByLabel('Temporary password').fill(temp);
  await admin.getByLabel('New password', { exact: true }).fill('long-password-2');
  await admin.getByLabel('Repeat new password').fill('long-password-2');
  await admin.getByRole('button', { name: 'Save password' }).click();
  await admin.getByText('coach@x.org').first().waitFor();
  noErrors(admin);
});
