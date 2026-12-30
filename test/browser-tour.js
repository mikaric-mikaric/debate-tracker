'use strict';
// Runs with: npm run test:browser. The tutorial of new speakers and coaches, and the question mark that explains a page,
// in a real browser.
const { sharedSite, ok, until } = require('./helpers');
const browserPage = require('./browser-page');
const test = require('node:test');
const assert = require('node:assert/strict');

const site = sharedSite(),
  { open, signIn, noErrors } = browserPage(site);

const title = page => page.locator('#tour-title').textContent();
const shown = (page, text) => page.locator('#tour-title').getByText(text, { exact: true }).waitFor();
// The box is in view, and beside the part that it explains instead of over it
async function wellPlaced(page) {
  const [box, hole, screen, waiting, plain] = await page.evaluate(() => {
    const { document, innerWidth, innerHeight } = globalThis,
      at = id => document.getElementById(id).getBoundingClientRect().toJSON(),
      { classList } = document.getElementById('tour');
    return [
      at('tour-box'),
      at('tour-hole'),
      [innerWidth, innerHeight],
      classList.contains('waiting'),
      classList.contains('plain'),
    ];
  });
  const what = await title(page);
  assert.ok(!waiting && !plain, `${what}: its part is on the page`);
  assert.ok(box.left >= 0 && box.top >= 0 && box.right <= screen[0] && box.bottom <= screen[1], `${what}: in view`);
  assert.ok(box.top >= hole.bottom || box.bottom <= hole.top, `${what}: beside its part`);
}
// Goes through all boxes, and gives their titles
async function readAll(page) {
  const titles = [];
  for (;;) {
    await page.locator('#tour:not(.waiting) #tour-box').waitFor();
    await page.waitForTimeout(60); // the page may still move to the part
    await wellPlaced(page);
    titles.push(await title(page));
    const last = await page.locator('#tour-leave').isHidden();
    await page.locator('#tour-next').click();
    if (last) return titles;
  }
}
const closed = page => page.locator('#tour').waitFor({ state: 'detached' });
const seen = async c => (await ok(c('GET', '/me'))).user.tutorial;
const isSeen = (c, much) => until(async () => (await seen(c)) === much, 'The server knows');

test('the tutorial: first what everyone needs, then the rest in the first team', async () => {
  const coach = await site.signUp('cora', 'coach'),
    ana = await site.signUp('ana', 'speaker');

  const page = await open();
  await signIn(page, 'cora@x.org', 'long-password-1');
  await shown(page, 'Welcome to Debate tracker');
  // Closing the page is not skipping: it starts again
  await page.locator('#tour-next').click();
  await page.reload();
  await shown(page, 'Welcome to Debate tracker');
  assert.equal(await seen(coach), 0);
  let titles = await readAll(page);
  assert.deepEqual(titles.slice(-2), ['Create your first team', 'More once you have a team']);
  await closed(page);
  await isSeen(coach, 1);
  await page.reload();
  await page.locator('#first-team').waitFor();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#tour').count(), 0, 'nothing more until there is a team');

  // The second part, on the team that the coach just made
  await page.locator('#first-team').click();
  await page.locator('#f-name').fill('Lions');
  await page.locator('#f-emails').fill('ana@x.org');
  await page.locator('#save').click();
  await shown(page, 'Change the team');
  titles = await readAll(page);
  for (const t of ['Give them a debate to watch', 'Skills', 'Give feedback', 'Give them a file', 'Your own motions'])
    assert.ok(titles.includes(t), t);
  assert.equal(titles.at(-1), 'Help on every page');
  await isSeen(coach, 2);
  await page.reload();
  await page.locator('#up-file').waitFor();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#tour').count(), 0, 'only once');
  noErrors(page);

  // A speaker who is in a team at the first sign-in gets both parts, and other steps than a coach. This one on a phone.
  const phone = await open('', { viewport: { width: 390, height: 700 } });
  await signIn(phone, 'ana@x.org', 'long-password-1');
  titles = await readAll(phone);
  assert.equal(titles[0], 'Welcome to Debate tracker');
  for (const t of [
    'Choose the recording',
    'Watch debates and tick them',
    'Rate your skills',
    'Tick what you practised',
  ])
    assert.ok(titles.includes(t) || t === 'Choose the recording', t); // uploading is off on this site
  assert.ok(titles.includes('Uploading is off'));
  assert.ok(!titles.includes('Give feedback'));
  await isSeen(ana, 2);
  noErrors(phone);
});

test('skipping the tutorial ends it for good, and the profile starts it again', async () => {
  const ben = await site.signUp('ben', 'speaker'),
    page = await open();
  await signIn(page, 'ben@x.org', 'long-password-1');
  await shown(page, 'Welcome to Debate tracker');
  await page.locator('#tour-leave').click();
  await page.locator('#toast').getByText('You can start the tutorial again').waitFor();
  await closed(page);
  await isSeen(ben, 2);
  await page.reload();
  await page.locator('#no-team').waitFor();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#tour').count(), 0);

  await page.locator('#me').click();
  await page.locator('#pf-tutorial').click();
  await shown(page, 'Welcome to Debate tracker');
  await page.keyboard.press('ArrowRight');
  await shown(page, 'Your profile');
  await page.keyboard.press('ArrowLeft');
  await shown(page, 'Welcome to Debate tracker');
  await page.keyboard.press('Escape');
  await closed(page);
  await until(async () => (await seen(ben)) === 2, 'Still seen');

  // Also from the last box of the question mark
  await page.locator('#help').click();
  while (!(await page.locator('#tour-leave').isHidden())) await page.locator('#tour-next').click();
  await page.locator('#tour-more').click();
  await shown(page, 'Welcome to Debate tracker');
  noErrors(page);
});

test('an admin gets no tutorial, and people with a temporary password get it after choosing their own', async () => {
  const boss = await site.admin(),
    { password } = await ok(boss('POST', '/admin/users', { email: 'dana@x.org', name: 'Dana', role: 'speaker' }));
  const page = await open();
  await signIn(page, 'dana@x.org', password);
  await page.locator('#pc').waitFor();
  assert.equal(await page.locator('#tour').count(), 0);
  await page.locator('#help').click();
  while (!(await page.locator('#tour-leave').isHidden())) await page.locator('#tour-next').click();
  assert.equal(await page.locator('#tour-more').isHidden(), true, 'no tutorial to start yet');
  await page.locator('#tour-next').click();
  await page.locator('#pc').fill(password);
  for (const box of await page.locator('#login input[autocomplete=new-password]').all())
    await box.fill('long-password-1');
  await page.locator('#login .main').click();
  await shown(page, 'Welcome to Debate tracker');
  noErrors(page);

  const admin = await open();
  await signIn(admin, 'boss@x.org', 'long-password-boss');
  await admin.locator('#backup').waitFor();
  assert.equal(await admin.locator('#tour').count(), 0);
  await admin.locator('#help').click();
  const titles = await readAll(admin);
  const panel = ['Teams', 'Default skills', 'Tab order', 'Training tab order', 'People', 'Guest speeches', 'Backup'];
  assert.deepEqual(titles.slice(0, panel.length), panel);
  noErrors(admin);
});

test('the question mark explains each page: every tab, and the pages without an account', async () => {
  const coach = await site.signUp('eva', 'coach'),
    fay = await site.signUp('fay', 'speaker');
  for (const c of [coach, fay]) await ok(c('PUT', '/me/tutorial', { seen: 2 }));
  await ok(coach('POST', '/teams', { name: 'Tigers', emails: ['fay@x.org'] }));

  // The first box of each page
  const first = async (page, text) => {
    await page.locator('#help').click();
    await shown(page, text);
    await page.waitForTimeout(100);
    await wellPlaced(page);
    await page.locator('#tour-leave').click();
    await closed(page);
  };
  const page = await open();
  await first(page, 'Time a speech');
  await page.locator('#go-upload').click();
  await page.locator('#guest').waitFor();
  await first(page, 'Uploading is off');
  await page.goto(site.root + '/#sign-in');
  await page.locator('#u').waitFor();
  await first(page, 'Sign in');
  await page.locator('#login .alt').first().click();
  await first(page, 'Full name');
  await page.goto(site.root + '/#shared/speech/' + 'y'.repeat(24));
  await page.locator('#public .empty').waitFor();
  await first(page, 'Nothing opens here');
  for (const legal of ['/privacy', '/terms']) {
    await page.goto(site.root + legal);
    await first(page, 'The rules of this site');
  }

  await page.goto(site.root);
  await signIn(page, 'fay@x.org', 'long-password-1');
  for (const [tab, text] of [
    ['upload', 'Uploading is off'],
    ['timer', 'Time a speech'],
    ['training', 'Speech homework'],
    ['speeches', 'Speeches by tournament'],
    ['calendar', 'What happens when'],
    ['motions', 'Where the motions come from'],
    ['references', 'Files to learn from'],
  ]) {
    await page.locator('#view-' + tab).click();
    await page.locator(`#view-${tab}[aria-pressed=true]`).waitFor();
    await page.waitForLoadState('networkidle');
    await first(page, text);
  }
  await page.locator('#me').click();
  await page.locator('#pf-name').waitFor();
  await first(page, 'Name');

  // Going to another page ends it
  await page.locator('#help').click();
  await shown(page, 'Name');
  await page.goBack();
  await closed(page);
  noErrors(page);
});

test('when the speeches cannot be loaded, the tutorial waits instead of asking over and over', async () => {
  const coach = await site.signUp('gina', 'coach');
  await site.signUp('hana', 'speaker');
  await ok(coach('PUT', '/me/tutorial', { seen: 2 }));
  for (const name of ['One', 'Two']) await ok(coach('POST', '/teams', { name, emails: ['hana@x.org'] }));
  const page = await open();
  await signIn(page, 'gina@x.org', 'long-password-1');
  await page.locator('#view-training').click();
  let times = 0;
  await page.route('**/api/teams/*/speeches', route => {
    times++;
    return route.fulfill({ status: 500, json: { error: 'Something went wrong.' } });
  });
  const other = await page.locator('#team option:not(:checked)').first().getAttribute('value');
  await page.locator('#team').selectOption(other);
  await page.waitForLoadState('networkidle');
  await page.locator('#help').click();
  while (!(await page.locator('#tour-leave').isHidden())) await page.locator('#tour-next').click();
  await page.locator('#tour-more').click();
  await page.waitForTimeout(1500);
  assert.ok(times > 0 && times < 5, `asked ${times} times`);
  // Once they can be loaded, it opens
  await page.unroute('**/api/teams/*/speeches');
  await page.locator('#view-training').click();
  await page.locator('#view-upload').click();
  await shown(page, 'Welcome to Debate tracker');
  noErrors(page);
});
