'use strict';
// The order of the tabs on every team page, which the admin chooses in the control panel
const { bad } = require('../errors');
const { TABS } = require('../../public/rules.js');
const { ordered, isOrder, stored, store } = require('./order');

// The order of a team page's tabs after Upload speech and Timer
const tabOrder = () => ordered(stored('tabs'), TABS);
function setTabOrder(list) {
  if (!isOrder(list, TABS)) throw bad('The request was not valid.');
  store('tabs', JSON.stringify(list));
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
