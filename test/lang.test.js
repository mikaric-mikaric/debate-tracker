'use strict';
// The dictionary: nothing missing, placeholders kept, Cyrillic made correctly.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { ROOT } = require('./helpers');
const { SR, text, error, cyrillic } = require('../public/lang.js');

// Finds tr`...` in the page's code, also with ${...} inside, and gives the text with {0}, {1}... in those places
function templates(code) {
  const found = [];
  const skip = (i, out) => {
    // i is just after the opening backtick; gives the place after the closing one
    let n = 0,
      text = '';
    for (; code[i] !== '`'; i++) {
      if (i >= code.length) throw new Error('A text does not end.');
      if (code[i] === '\\') {
        text += code[i] + code[++i];
        continue;
      }
      if (code[i] !== '$' || code[i + 1] !== '{') {
        text += code[i];
        continue;
      }
      text += `{${n++}}`;
      let depth = 1;
      i += 2;
      for (; depth; i++) {
        if (code[i] === '`') i = skip(i + 1, /\btr$/.test(code.slice(i - 3, i)) ? found : null) - 1;
        else if (code[i] === "'" || code[i] === '"') {
          const q = code[i];
          for (i++; code[i] !== q; i++) if (code[i] === '\\') i++;
        } else if (code[i] === '{') depth++;
        else if (code[i] === '}') depth--;
      }
      i--;
    }
    out?.push(text);
    return i + 1;
  };
  for (const m of code.matchAll(/\btr`/g)) skip(m.index + 3, found);
  return found;
}
const plain = s =>
  s
    .replace(/\\u([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\n/g, '\n')
    .replace(/\\(.)/g, '$1');
const STRING = /'((?:[^'\\]|\\.)*)'/g;

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
// Every JavaScript file in a folder, in one text, without the comments
const code = (folder, skip = /^$/) =>
  fs
    .readdirSync(path.join(ROOT, folder), { recursive: true })
    .filter(f => f.endsWith('.js') && !skip.test(f))
    .map(f => read(path.join(folder, f)))
    .join('\n')
    .replace(/(^|\s)\/\/ .*$/gm, '');
const marks = s => [...new Set(s.match(/\{\d\}/g) || [])].sort().join();
const has = s => assert.ok(Object.hasOwn(SR, plain(s)), `No translation for: ${plain(s)}`);

// What is between the brackets of each call, such as every bad(…). Calls can span several lines.
function calls(src, name) {
  const found = [];
  for (const m of src.matchAll(new RegExp(`(?<![\\w.])(?:${name})\\(`, 'g'))) {
    const start = m.index + m[0].length;
    let depth = 0,
      quote = '',
      i = start;
    for (; i < src.length; i++) {
      const c = src[i];
      if (quote) {
        if (c === '\\') i++;
        else if (c === quote) quote = '';
      } else if ('\'"`'.includes(c)) quote = c;
      else if (c === '(') depth++;
      else if (c === ')' && --depth < 0) break;
    }
    found.push(src.slice(start, i));
  }
  return found;
}
// The strings in a piece of code, with X in place of each ${…}
const strings = src =>
  [...src.matchAll(/'((?:[^'\\]|\\.)*)'|`([^`]*)`|"([^"]*)"/g)].map(m =>
    plain((m[1] ?? m[2] ?? m[3]).replace(/\$\{[^}]*\}/g, 'X')),
  );
const sentence = s => /^[A-Z{].* .*[.!?]$/s.test(s);

const page = code('public/js'),
  server = code('lib', /^translations/);

test('every translation keeps the places for names and numbers', () => {
  for (const [english, serbian] of Object.entries(SR))
    for (const s of [serbian].flat()) assert.equal(marks(s), marks(english), english);
});

test('every text of the page has a translation', () => {
  for (const f of ['index', 'privacy', 'terms'])
    for (const [, s] of read(`public/${f}.html`).matchAll(/data-t="(.*?)"/g)) has(s);
  const texts = templates(page);
  assert.ok(texts.length > 200 && texts.some(t => t.includes('{1}')));
  texts.forEach(has);
  for (const [, s] of page.matchAll(/\btr\('((?:[^'\\]|\\.)*)'/g)) has(s);
  const lists = /const K = \{([^]*?)\n\};/.exec(page)[1];
  for (const m of lists.replace(/kind: '\w+'/g, '').matchAll(STRING)) has(m[1]); // headings and labels of the two lists
  for (const m of /const NAMES = \{([^]*?)\};/.exec(page)[1].matchAll(STRING)) has(m[1]); // the calendar's legend
  for (const [, s] of read('public/theme.js').matchAll(/'((?:Light|Dark) theme)'/g)) has(s);
});

test('every email has a translation', () => {
  // t is what reminders and the calendar link call the translation into the person's language
  const texts = ['post', 'Lang\\.text', 't']
    .flatMap(name => calls(server, name))
    .flatMap(strings)
    .filter(s => /^[A-Z{].* /.test(s));
  assert.ok(texts.length >= 12, String(texts.length));
  texts.forEach(has);
});

test('every error message has a translation', () => {
  const texts = ['bad', 'Fail', 'tries\\.limit', 'limiter'].flatMap(name => calls(server, name)).flatMap(strings);
  texts.push(...strings(read('lib/accounts/tries.js')));
  // Why a transcription failed: from the server, or from transcribe.py
  for (const [, s] of server.matchAll(/result\.error \|\| '([^']*)'/g)) texts.push(s);
  for (const m of read('transcribe.py').matchAll(/(?:error=f?|Problem\()(?:'([^']*)'|"([^"]*)")/g))
    texts.push((m[1] ?? m[2]).replace(/\{[^}]*\}/g, 'X'));
  const messages = texts.filter(sentence);
  assert.ok(messages.length > 100, String(messages.length));
  for (const m of messages) assert.notEqual(error('sr-Latn', m), m, 'No translation for: ' + m);
});

test("the speech timer's formats, speeches and sides", async () => {
  const { FORMATS, custom } = await import(pathToFileURL(path.join(ROOT, 'public/js/timing.js')).href);
  for (const f of [...FORMATS, custom(5, true)]) {
    for (const k of [f.name, ...f.speeches.map(s => s.name), ...(f.prep?.sides || [])])
      assert.ok(Object.hasOwn(SR, k), `No translation for: ${k}`);
    assert.ok(
      f.speeches.every(s => !Object.hasOwn(SR, s.role)),
      'role abbreviations are not translated',
    );
  }
});
test('Cyrillic', () => {
  assert.equal(cyrillic('Ljubav, NJEGOŠ, džep, đak, ćevap, Šuma'), 'Љубав, ЊЕГОШ, џеп, ђак, ћевап, Шума');
  assert.equal(text('sr-Cyrl', 'Sent to {0}.', ['ana@x.org']), 'Послато на ana@x.org.');
  assert.equal(text('sr-Cyrl', 'Watch on YouTube'), 'Гледај на YouTube-у');
  assert.deepEqual(
    [1, 3, 5, 11, 21, 112].map(n => text('sr-Latn', '{0} rounds', [n])),
    ['1 runda', '3 runde', '5 rundi', '11 rundi', '21 runda', '112 rundi'],
  );
  assert.equal(text('en', '{0} rounds', [5]), '5 rounds');
  assert.equal(text('sr-Latn', 'Something new'), 'Something new');
  assert.equal(error('sr-Cyrl', 'Team name is required.'), 'Попуни поље „Име тима“.');
  assert.equal(text('sr-Cyrl', 'Left for {0}', ['{1}$&']), 'Преостало: {1}$&');
});
