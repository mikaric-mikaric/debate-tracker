'use strict';
// Settings for the whole site that the admin changes in the control panel
const { get, run } = require('../db');
const { TABS } = require('../public/rules.js');
const { bad } = require('./common');

const read = key => get('SELECT value FROM settings WHERE key = ?', key)?.value;
const write = (key, value) =>
  run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );

// The order of a team page's tabs after Upload speech. A tab added in a later version, and missing from a saved order, goes last.
function tabOrder() {
  let saved = [];
  try {
    saved = JSON.parse(read('tabs') || '[]');
  } catch {}
  const known = saved.filter(t => TABS.includes(t));
  return [...known, ...TABS.filter(t => !known.includes(t))];
}
function setTabOrder(list) {
  if (!Array.isArray(list) || list.length !== TABS.length || TABS.some(t => !list.includes(t)))
    throw bad('The request was not valid.');
  write('tabs', JSON.stringify(list));
}

module.exports = { tabOrder, setTabOrder };
