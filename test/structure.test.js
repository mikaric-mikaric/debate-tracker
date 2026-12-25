'use strict';
// The rules that keep the code easy to add to (docs/code.md explains them): no two files need each other, the browser's
// core and the server's small tools stand on their own, every part that a file asks for exists, and no file grows too long.
const { ROOT } = require('./helpers');
const { joinModules } = require('../lib/http/join');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const files = (folder, end) =>
  fs
    .readdirSync(path.join(ROOT, folder), { recursive: true })
    .map(f => path.join(folder, String(f)))
    .filter(f => f.endsWith(end));
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const lines = f => read(f).split('\n').length;

// { file: [the files it needs] }
const needs = (list, pattern, resolve) =>
  Object.fromEntries(
    list.map(f => [f, [...read(f).matchAll(pattern)].map(m => resolve(path.join(path.dirname(f), m[1])))]),
  );
const page = needs(files('public/js', '.js'), /(?:from|import) ?\(?'(\.[^']+)'/g, f => f),
  server = needs(files('lib', '.js'), /require\('(\.[^']+)'\)/g, f => {
    if (/\.js(on)?$/.test(f)) return f;
    return fs.existsSync(path.join(ROOT, f + '.js')) ? f + '.js' : path.join(f, 'index.js');
  });

// A circle of files that need each other, or null
function circle(graph) {
  const done = new Set();
  const visit = (file, way) => {
    if (way.includes(file)) return [...way.slice(way.indexOf(file)), file];
    if (done.has(file)) return null;
    done.add(file);
    for (const next of graph[file] || []) {
      const found = visit(next, [...way, file]);
      if (found) return found;
    }
    return null;
  };
  for (const file of Object.keys(graph)) {
    const found = visit(file, []);
    if (found) return found.join(' → ');
  }
  return null;
}

test('files do not need each other in a circle', () => {
  assert.ok(Object.keys(page).length > 50 && Object.keys(server).length > 50);
  assert.equal(circle({ a: ['b'], b: ['c'], c: ['b'] }), 'b → c → b', 'the check itself');
  assert.equal(circle(page), null);
  assert.equal(circle(server), null);
});

test('every file that is asked for exists, and none is left over', () => {
  for (const graph of [page, server])
    for (const [file, list] of Object.entries(graph))
      for (const f of list) assert.ok(fs.existsSync(path.join(ROOT, f)), `${file} needs ${f}`);
  const STARTS = ['public/js/main.js', 'public/js/legal.js'], // the pages in lib/http/html/ name these
    asked = new Set(Object.values(page).flat());
  for (const f of Object.keys(page)) assert.ok(asked.has(f) || STARTS.includes(f), `${f} is never used`);
});

test('git leaves no part of the code out', t => {
  const git = spawnSync('git', ['ls-files', '--others', '--ignored', '--exclude-standard', 'lib', 'public', 'test'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (git.status) return t.skip('this is not a git repository, such as an unzipped copy');
  const left = git.stdout.split('\n').filter(f => f && !f.includes('.DS_Store'));
  assert.deepEqual(left, [], '.gitignore hides these files, so they would be missing from the repository and the zip');
});

test('the modules of the page are joined into one file', () => {
  const join = modules => joinModules('/a.js', address => modules[address]),
    run = modules => new Function(`${join(modules)}\nreturn $modules['/a.js'];`)();
  const c = `export const [one] = [1];`; // not a way that join.js knows
  assert.deepEqual(
    run({
      '/a.js': `import './x/side.js';\nimport { add, n as start } from './x/b.js';\nexport const sum = add(start);`,
      '/x/side.js': `import { list } from './b.js';\nlist.push('side');`,
      '/x/b.js': `export * from './c.js';\nexport const list = [];\nexport function add(x) {\n  return x + two + list.length;\n}\nconst two = 2;`,
      '/x/c.js': `export const { n, m: other } = { n: 10, m: 5 };\nexport async function later() {}`,
    }),
    { sum: 13 },
  );
  assert.throws(() => join({ '/a.js': `import { b } from './b.js';`, '/b.js': `const b = 1;` }), /does not export/);
  assert.throws(
    () => join({ '/a.js': `import { b } from './b.js';` }),
    /\/a\.js imports \/b\.js, which does not exist/,
  );
  assert.throws(() => join({ '/a.js': c }), /does not know this way/);
  assert.throws(() => join({ '/a.js': `import b from './b.js';`, '/b.js': '' }), /does not know this way/);
  assert.throws(
    () => join({ '/a.js': `import { b } from './b.js';`, '/b.js': `import './a.js';\nexport const b = 1;` }),
    /need each other: \/a\.js → \/b\.js → \/a\.js/,
  );
});

test("the browser's core needs nothing outside itself, and the server's tools need no feature", () => {
  for (const [f, list] of Object.entries(page))
    if (f.startsWith('public/js/core/'))
      for (const n of list) assert.ok(n.startsWith('public/js/core/'), `${f} needs ${n}`);
  for (const [f, list] of Object.entries(server))
    if (f.startsWith('lib/util/')) for (const n of list) assert.ok(n.startsWith('lib/util/'), `${f} needs ${n}`);
});

test('the styles: every part is used, and every colour a part uses is there', () => {
  const parts = files('public/css', '.css'),
    listed = [...read('public/style.css').matchAll(/^@import '(.*?)';$/gm)].map(m => 'public/' + m[1]);
  assert.deepEqual([...listed].sort(), parts.sort());
  const given = f => [...read(f).matchAll(/(--[\w-]+):/g)].map(m => m[1]),
    everywhere = ['base', 'icons'].flatMap(f => given(`public/css/${f}.css`)); // in :root
  for (const f of parts)
    for (const [, name] of read(f).matchAll(/var\((--[\w-]+)/g))
      assert.ok(everywhere.includes(name) || given(f).includes(name), `${f} uses ${name}`);
});

test('no file is so long that nobody wants to read it', () => {
  const mayGrow = f => f.startsWith('lib/translations/') || f === 'lib/db/upgrades.js'; // lists, which only get longer
  for (const f of [...Object.keys(page), ...Object.keys(server), ...files('public/css', '.css')])
    if (!mayGrow(f)) assert.ok(lines(f) <= 400, `${f} has ${lines(f)} lines`);
});
