// Sharing outside the team: who can see something, and the links to it. Speeches have a link each; debates, materials
// and files show on one page, the shared materials of whoever added them.
import { copyText, el, field, tr } from '../core.js';

export const sharedLink = (kind, key) => `${location.origin}/#shared/${kind}/${key}`;
// The same three choices for speeches, debates, materials and files
export const shareChoices = () => [
  ['', tr`Only the team`],
  ['public', tr`Anyone with the link`],
  ['users', tr`Only people signed in to this site, with the link`],
];
// Where a shared debate, material or file shows
export const sharedNote = share =>
  share === 'public'
    ? tr`On your shared page, for anyone with the link.`
    : share === 'users'
      ? tr`On your shared page, for people signed in to this site.`
      : '';
// A read-only box with a link, and a button that copies it
export const linkBox = (id, url, label = tr`Link`) =>
  el(
    'form',
    { className: 'pf-row share-link', onsubmit: e => e.preventDefault() },
    field(label, el('input', { type: 'text', id, readOnly: true, value: url, onfocus: e => e.target.select() })),
    el('button', {
      className: 'main',
      type: 'button',
      id: id + '-copy',
      textContent: tr`Copy link`,
      onclick: () => copyText(url, tr`Link copied.`),
    }),
  );
