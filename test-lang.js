'use strict';
// The dictionary: nothing missing, placeholders kept, Cyrillic made correctly.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { SR, text, error, cyrillic } = require('./public/lang.js');

const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), marks = s => [...new Set(s.match(/\{\d\}/g) || [])].sort().join();
test('every text has a translation', () => {
  for (const [k, v] of Object.entries(SR)) assert.equal(marks(typeof v === 'function' ? v(1, 1) : v), marks(k), k);
  for (const m of read('public/index.html').matchAll(/data-t="(.*?)"/g)) assert.ok(SR[m[1]], m[1]);
  for (const m of read('public/app.js').matchAll(/\btr(?:`([^`$]*)`|\('([^']*)')/g)) { const k = (m[1] ?? m[2]).replace(/\\u([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))); assert.ok(SR[k], k); }
  for (const m of (read('server.js') + read('transcribe.py')).matchAll(/(?:bad\(|new Fail\(\d+, |error=f?)(?:'([^']*)'|`([^`]*)`|"([^"]*)")/g)) {
    const k = (m[1] ?? m[2] ?? m[3]).replace(/\$?\{[^}]*\}/g, 'X'); assert.notEqual(error('sr-Latn', k), k, k);
  }
});
test('Cyrillic', () => {
  assert.equal(cyrillic('Ljubav, NJEGOŠ, džep, đak, ćevap, Šuma'), 'Љубав, ЊЕГОШ, џеп, ђак, ћевап, Шума');
  assert.equal(text('sr-Cyrl', 'Sent to {0}.', ['ana@x.org']), 'Послато на ana@x.org.'); assert.equal(text('sr-Cyrl', 'Watch on YouTube'), 'Гледај на YouTube-у');
  assert.deepEqual([1, 3, 5, 11, 21, 112].map(n => text('sr-Latn', '{0} rounds', [n])), ['1 runda', '3 runde', '5 rundi', '11 rundi', '21 runda', '112 rundi']);
  assert.equal(text('en', '{0} rounds', [5]), '5 rounds'); assert.equal(text('sr-Latn', 'Something new'), 'Something new');
  assert.equal(error('sr-Cyrl', 'Team name is required.'), 'Попуни поље „Име тима“.'); assert.equal(text('sr-Cyrl', 'Left for {0}', ['{1}$&']), 'Преостало: {1}$&');
});
