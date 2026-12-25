'use strict';
// Serbian. The English text is the key, and only Latin script is written; Cyrillic is made from it, letter by letter.
// - {0}, {1} are filled in later and never converted, so names and links stay as people wrote them.
// - [[Text]] in double brackets stays in Latin script too.
// - Three texts in a list are the plural forms, for 1 runda, 2 runde and 5 rundi. The number is the last {n} of the English text.
// To change a translation, edit the text on the right in one of the files in sr/ and restart the app.
// To add a text, put it in the file of the part of the site that shows it. npm test says which texts are missing.
const AREAS = [
  'common',
  'accounts',
  'profile',
  'teams',
  'record',
  'types',
  'speeches',
  'guest',
  'references',
  'motions',
  'timer',
  'calendar',
  'sharing',
  'tour',
  'admin',
  'emails',
  'errors',
];

const sr = {};
for (const area of AREAS)
  for (const [english, serbian] of Object.entries(require(`./sr/${area}.js`))) {
    if (Object.hasOwn(sr, english))
      throw new Error(`"${english}" is translated twice. The second one is in ${area}.js.`);
    sr[english] = serbian;
  }

module.exports = { sr, errors: Object.keys(require('./sr/errors.js')) };
