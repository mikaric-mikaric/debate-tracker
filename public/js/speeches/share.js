// Sharing a speech outside the team: who can read it, whether visitors comment, and its link. Its speaker changes it.
import { api, dialog, el, tr } from '../core.js';
import { linkBox, shareChoices, sharedLink } from '../sharing/share.js';
import { reopen } from './place.js';

export function shareLine(s, full) {
  const set = async values => {
    await api('PUT', `/speeches/${s.id}/share`, values);
    await reopen(s.id);
  };
  const button = (name, textContent, onclick, className) =>
    el('button', { className, id: `t-${name}-${s.id}`, textContent, onclick });
  return el(
    'div',
    { className: 'share-line', id: 'share-' + s.id },
    el('p', { textContent: whoReads(full) }),
    full.key ? linkBox('share-url-' + s.id, sharedLink('speech', full.key)) : null,
    s.may.owner
      ? el(
          'div',
          { className: 'acts' },
          button('share', full.share ? tr`Change sharing` : tr`Share`, () => change(full, set), 'mini ed'),
          full.key ? button('renew', tr`New link`, () => renew(full, set), 'mini') : null,
        )
      : null,
  );
}
function whoReads({ share, guests }) {
  if (!share) return tr`Not shared. Only the team and coaches read it.`;
  return (
    (share === 'public'
      ? tr`Shared: anyone with the link can read the details and the transcript.`
      : tr`Shared: people signed in to this site who have the link can read the details and the transcript.`) +
    ' ' +
    (guests ? tr`Visitors can comment.` : tr`Visitors cannot comment.`)
  );
}
const change = ({ share, guests }, set) =>
  dialog(
    tr`Share this speech`,
    [
      ['share', tr`Who can read it`, shareChoices(), share],
      [
        'guests',
        tr`Comments from visitors`,
        [
          ['', tr`Off`],
          ['1', tr`On: visitors can comment, also without an account`],
        ],
        guests ? '1' : '',
      ],
    ],
    v => set({ share: v.share, guests: !!v.guests }),
    {
      text: tr`A shared speech shows its details and the transcript, never the notes or your team's comments. Only people with the link find it.`,
    },
  );
const renew = ({ share, guests }, set) =>
  dialog(tr`Make a new link?`, [], () => set({ share, guests, renew: true }), {
    text: tr`The old link stops working. Send the new one to the people who should still read the speech.`,
    button: tr`New link`,
  });
