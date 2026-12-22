'use strict';
// How debates, materials and names are written in lists, calendars and emails

// A debate has a motion; a material has a comment, or else only its link
const titleOf = item => (item.kind === 'debate' ? item.motion : item.comment || item.link);
// Long texts with line breaks, for places with room for one line
const oneLine = text => text.replace(/\s+/g, ' ').trim().slice(0, 200);
const firstName = name => name.trim().split(/\s+/)[0];

module.exports = { titleOf, oneLine, firstName };
