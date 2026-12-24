'use strict';
// The order of the tabs on every team page, which the admin chooses in the control panel
const { get, run } = require('../db');
const { bad } = require('../errors');
const { TABS } = require('../../public/rules.js');

const read = key => get('SELECT value FROM settings WHERE key = ?', key)?.value;
const write = (key, value) =>
  run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );
// The order of a team page's tabs after Upload speech and Timer. A tab added in a later version, and missing from a saved order, goes last.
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

const routes = [
  // The order of the tabs on every team page, for everyone
  {
    method: 'PUT',
    path: '/api/admin/tabs',
    access: 'admin',
    handle: ({ data }) => {
      setTabOrder(data.tabs);
      return { tabs: tabOrder() };
    },
  },
];

module.exports = { tabOrder, routes };
