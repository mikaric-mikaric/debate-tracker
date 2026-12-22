// Edit and Delete as two small icons after a name, for whoever runs the team
import { el, iconButton, state, tr } from '../core.js';

export const editIcons = (id, what, edit, remove) =>
  state.cur.manage
    ? el(
        'span',
        { className: 'ic-acts' },
        iconButton('ic ic-edit', 'e-' + id, tr`Edit ${what}`, edit),
        iconButton('ic ic-del', 'd-' + id, tr`Delete ${what}`, remove),
      )
    : null;
