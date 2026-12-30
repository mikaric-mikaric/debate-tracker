'use strict';
// The order of the sections on the Training tab, which the admin chooses in the control panel. A new team starts with the
// order saved last. The admin can also give that order to every team there is.
const { run, tx } = require('../db');
const { bad } = require('../errors');
const { SECTIONS } = require('../../public/rules.js');
const { ordered, isOrder, stored, store } = require('./order');

// A team's stored order as a list
const sectionOrder = team => ordered(team, SECTIONS);
const forNewTeams = () => stored('sections');

function setSections({ sections: list, everyone }) {
  if (!isOrder(list, SECTIONS) || typeof everyone !== 'boolean') throw bad('The request was not valid.');
  const value = JSON.stringify(list);
  tx(() => {
    store('sections', value);
    if (everyone) run('UPDATE teams SET sections = ?', value);
  });
}

const routes = [
  {
    method: 'PUT',
    path: '/api/admin/sections',
    access: 'admin',
    handle: ({ data }) => {
      setSections(data);
      return { sections: sectionOrder(forNewTeams()) };
    },
  },
];

module.exports = { sectionOrder, forNewTeams, routes };
