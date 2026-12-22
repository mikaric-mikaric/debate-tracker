'use strict';
// The privacy policy and the terms are filled in from the settings, so they describe only what this site uses.
const { EMAIL, BASE_URL, owner, contact, google, smtp, directory, transcribe } = require('../config');
const Lang = require('../../public/lang.js');

if (!owner || !EMAIL.test(contact))
  console.error(
    'The privacy policy and terms need SITE_OWNER (who runs the site) and CONTACT_EMAIL (where people can reach you).',
  );

// Parts between <!--if google--> and <!--end--> stay only when that feature is on
const uses = { google: google.on, mail: smtp.on, directory: directory.on, speech: transcribe.on };
const escape = text => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const values = {
  owner: escape(owner || 'the person who runs this site'),
  contact: EMAIL.test(contact) ? `<a href="mailto:${escape(contact)}">${escape(contact)}</a>` : "this site's admin",
  site: BASE_URL ? `<a href="${escape(BASE_URL)}/">${escape(BASE_URL.replace(/^https?:\/\//, ''))}</a>` : 'this site',
};

// The Cyrillic text is made from the Latin one, outside tags. [[Text]] and {{values}} stay in Latin script.
const cyrillic = article =>
  article
    .replace('lang="sr-Latn"', 'lang="sr-Cyrl"')
    .replace(/(<[^>]*>)|([^<]+)/g, (_, tag, text) => tag || Lang.cyrillic(text.replace(/\{\{\w+\}\}/g, '[[$&]]')));

const legalPage = html =>
  html
    .replace(/<article [^>]*lang="sr-Latn">[^]*?<\/article>/, latin => latin + '\n' + cyrillic(latin))
    .replace(/\[\[|\]\]/g, '')
    .replace(/<!--if (\w+)-->([^]*?)<!--end-->/g, (_, feature, part) => (uses[feature] ? part : ''))
    .replace(/\{\{(owner|contact|site)\}\}/g, (_, name) => values[name]);

module.exports = { legalPage };
