'use strict';
// The rules that keep the code easy to add to (docs/code.md explains them): no two files need each other, the browser's
// core and the server's small tools stand on their own, every part that a file asks for exists, and no file grows too long.
const { ROOT } = require('./helpers');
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
  const asked = new Set(Object.values(page).flat());
  for (const f of Object.keys(page)) assert.ok(asked.has(f) || f === 'public/js/main.js', `${f} is never used`);
});

test('what the browser modules ask of each other is there', () => {
  // Also the names behind export * from
  const exported = f => [
    ...[...read(f).matchAll(/^export (?:async )?(?:const|let|function) (?:\{([^}]*)\}|([\w$]+))/gm)].flatMap(m =>
      m[1] ? m[1].split(',').map(s => s.trim()) : m[2],
    ),
    ...[...read(f).matchAll(/^export \* from '([^']+)'/gm)].flatMap(m => exported(path.join(path.dirname(f), m[1]))),
  ];
  for (const f of Object.keys(page))
    for (const [, names, from] of read(f).matchAll(/^import \{([^}]*)\} from '([^']+)'/gm)) {
      const there = exported(path.join(path.dirname(f), from));
      for (const name of names.split(',').map(s => s.trim().split(' as ')[0]))
        if (name) assert.ok(there.includes(name), `${f}: ${from} has no ${name}`);
    }
});

test("the browser's core needs nothing outside itself, and the server's tools need no feature", () => {
  for (const [f, list] of Object.entries(page))
    if (f.startsWith('public/js/core/'))
      for (const n of list) assert.ok(n.startsWith('public/js/core/'), `${f} needs ${n}`);
  for (const [f, list] of Object.entries(server))
    if (f.startsWith('lib/util/')) for (const n of list) assert.ok(n.startsWith('lib/util/'), `${f} needs ${n}`);
});

test('no file is so long that nobody wants to read it', () => {
  const mayGrow = f => f.startsWith('lib/translations/') || f === 'lib/db/upgrades.js'; // lists, which only get longer
  for (const f of [...Object.keys(page), ...Object.keys(server)])
    if (!mayGrow(f)) assert.ok(lines(f) <= 400, `${f} has ${lines(f)} lines`);
});
