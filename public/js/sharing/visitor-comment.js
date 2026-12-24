// One comment from outside the team, on the shared page of a speech and on the team's own page of it
import { api, confirmDelete, dayOf, deleteButton, el, tr } from '../core.js';

// after: draws the page again when the comment was deleted. address: where it is deleted.
export const visitorComment = (c, after, address = '/visitor-comments/' + c.id) =>
  el(
    'li',
    {},
    el(
      'p',
      { className: 'by' },
      el('strong', { textContent: c.name + (c.mine ? ' ' + tr`(you)` : '') }),
      ' ' + (c.guest ? tr`guest` + ', ' : '') + dayOf(c.created),
    ),
    el('p', { textContent: c.text }),
    c.can
      ? el(
          'div',
          { className: 'acts' },
          deleteButton(
            'vc-del-' + c.id,
            '',
            () =>
              confirmDelete(tr`Delete comment?`, tr`This cannot be undone.`, async () => {
                await api('DELETE', address);
                await after();
              }),
            tr`Delete comment`,
          ),
        )
      : null,
  );
