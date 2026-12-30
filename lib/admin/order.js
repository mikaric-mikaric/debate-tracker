'use strict';
// Lists that the admin puts in order, the tabs and the sections of the Training tab, and where the order is kept
const { get, run } = require('../db');

// A stored order (JSON) of the names in all. A name added in a later version, and missing from it, goes last.
function ordered(stored, all) {
  let saved = [];
  try {
    saved = JSON.parse(stored || '[]');
  } catch {}
  const known = saved.filter(name => all.includes(name));
  return [...known, ...all.filter(name => !known.includes(name))];
}
// Whether list has each of the names once
const isOrder = (list, all) => Array.isArray(list) && list.length === all.length && all.every(n => list.includes(n));

const stored = key => get('SELECT value FROM settings WHERE key = ?', key)?.value || '';
const store = (key, value) =>
  run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );

module.exports = { ordered, isOrder, stored, store };
