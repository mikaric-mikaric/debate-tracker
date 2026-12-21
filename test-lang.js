'use strict';
// The dictionary: nothing missing, placeholders kept, Cyrillic made correctly.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { SR, text, error, cyrillic } = require('./public/lang.js');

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

const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8'),
  marks = s => [...new Set(s.match(/\{\d\}/g) || [])].sort().join();
test('every text has a translation', () => {
  for (const [k, v] of Object.entries(SR)) assert.equal(marks(typeof v === 'function' ? v(1, 1) : v), marks(k), k);
  for (const f of ['index', 'privacy', 'terms'])
    for (const m of read(`public/${f}.html`).matchAll(/data-t="(.*?)"/g)) assert.ok(SR[m[1]], m[1]);
  const page = fs
      .readdirSync(path.join(__dirname, 'public/js'))
      .map(f => read('public/js/' + f))
      .join('\n')
      .replace(/(^|\s)\/\/ .*$/gm, ''),
    has = s => assert.ok(Object.hasOwn(SR, plain(s)), `No translation for: ${plain(s)}`);
  const texts = templates(page);
  assert.ok(texts.length > 200 && texts.some(t => t.includes('{1}')));
  texts.forEach(has);
  for (const m of page.matchAll(/\btr\('((?:[^'\\]|\\.)*)'/g)) has(m[1]);
  const lists = /const K = \{([^]*?)\n\};/.exec(page)[1];
  for (const m of lists.replace(/kind: '\w+'/g, '').matchAll(STRING)) has(m[1]); // headings and labels of the two lists
  for (const m of /const NAMES = \{([^]*?)\};/.exec(page)[1].matchAll(STRING)) has(m[1]); // the calendar's legend
  // Emails, and what the server says about a speech that failed
  let n = 0;
  const strings = s => {
    for (const m of s.matchAll(STRING))
      if (/^[A-Z{].* /.test(m[1])) {
        has(m[1]);
        n++;
      }
  };
  const server = ['server.js', ...fs.readdirSync(path.join(__dirname, 'lib')).map(f => 'lib/' + f)]
    .map(read)
    .join('\n');
  // From each email (or failed speech) to the end of its call. Calls can span several lines.
  const callFrom = (src, i) => {
    let depth = 0,
      quote = '';
    for (let j = i; j < src.length; j++) {
      const c = src[j];
      if (quote) {
        if (c === '\\') j++;
        else if (c === quote) quote = '';
      } else if ('\'"`'.includes(c)) quote = c;
      else if (c === '(') depth++;
      else if (c === ')' && --depth < 0) return src.slice(i, j);
      else if (c === ';' && depth === 0) return src.slice(i, j);
    }
    return src.slice(i);
  };
  for (const m of server.matchAll(/\bpost\(\s*u,\s|Lang\.text\(|result\.error \|\|/g))
    strings(
      callFrom(server, m.index)
        .replace(/log\(.*/, '')
        .replace(/bad\([^]*?\)/g, '')
        .replace(/run\("[^"]*"/, '')
        .replace(/run\('[^']*'/, ''),
    );
  strings(read('reminders.js').split('const { name, email, lang }')[1].split('catch (e)')[0]);
  assert.ok(n >= 12, String(n));
  for (const m of read('public/theme.js').matchAll(/'((?:Light|Dark) theme)'/g)) has(m[1]);
  for (const m of (server + read('transcribe.py')).matchAll(
    /(?:bad\(|new Fail\(\d+, |error=f?|Problem\()(?:'([^']*)'|`([^`]*)`|"([^"]*)")/g,
  )) {
    const k = (m[1] ?? m[2] ?? m[3]).replace(/\$?\{[^}]*\}/g, 'X');
    assert.notEqual(error('sr-Latn', k), k, k);
  }
});
test("the speech timer's formats, speeches and sides", async () => {
  const { FORMATS, custom } = await import(
    require('node:url').pathToFileURL(path.join(__dirname, 'public/js/timing.js')).href
  );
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
