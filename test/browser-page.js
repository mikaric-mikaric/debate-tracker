'use strict';
// A real browser (Chromium, through Playwright) for the browser tests: browser.js and browser-tour.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

module.exports = site => {
  let browser;
  test.before(async () => {
    browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  });
  test.after(() => browser?.close());

  return {
    // A new browser window, in English, that fails the test on any error in the page
    async open(address = '', more = {}) {
      const context = await browser.newContext({ locale: 'en-GB', ...more }),
        page = await context.newPage();
      page.errors = [];
      page.on('pageerror', e => page.errors.push(e.message));
      // The browser also logs answers such as 401 before sign-in; those are expected, so only script errors count
      page.on(
        'console',
        m => m.type() === 'error' && !/^Failed to load resource/.test(m.text()) && page.errors.push(m.text()),
      );
      await page.goto(site.root + address);
      return page;
    },
    async signIn(page, email, password) {
      await page.locator('#go-in').click();
      await page.locator('#u').fill(email);
      await page.locator('#p').fill(password);
      await page.locator('#login .main').click();
    },
    // On the sign-in page that an address of a team leads to
    async signInHere(page, person) {
      await page.locator('#u').fill(person.me.email);
      await page.locator('#p').fill(person.password);
      await page.locator('#login .main').click();
    },
    noErrors: page => assert.deepEqual(page.errors, []),
  };
};
