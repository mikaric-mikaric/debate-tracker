// What the tables of the control panel are made of
import { $, el, iconButton, refreshTeams, toast, tr } from '../core.js';

// A cell of a table. On a phone, each cell shows its heading.
export function cell(heading, ...contents) {
  const c = el('td', {}, ...contents);
  if (heading) c.dataset.l = heading;
  return c;
}
export const table = (headings, rows) =>
  el(
    'table',
    {},
    el('thead', {}, el('tr', {}, ...headings.map(textContent => el('th', { textContent })))),
    el('tbody', {}, ...rows.map(cells => el('tr', {}, ...cells))),
  );
// A button in a row. Its name for screen readers has what it is about: "Reset password Ana"
export const rowButton = (textContent, what, onclick, className = 'mini') =>
  el('button', { className, textContent, ariaLabel: `${textContent} ${what}`, onclick });
export const rowEdit = (what, onclick) => rowButton(tr`Edit`, what, onclick, 'mini ed');
// A section with a heading, and a button beside it
export const section = (title, add, ...contents) =>
  el(
    'section',
    {},
    add ? el('div', { className: 'row' }, el('h2', { textContent: title }), add) : el('h2', { textContent: title }),
    ...contents,
  );
export const addButton = (id, textContent, onclick, disabled = false) =>
  el('button', { className: 'main', id, textContent, onclick, disabled });

// The arrows that move row i of a list up and down. move(by) saves it, with by -1 or 1. After that the panel is drawn
// again, so the arrow that was used gets the focus back; at the end of the list, the other arrow does.
export function moveArrows(name, id, what, i, length, move) {
  const arrow = (way, by, label, ariaLabel, end, nextEnd) =>
    iconButton(
      'mini arrow ' + way,
      `${name}-${way}-${id}`,
      label,
      async () => {
        const other = way === 'up' ? 'down' : 'up';
        try {
          await move(by);
          await refreshTeams();
          $(`${name}-${nextEnd ? other : way}-${id}`)?.focus();
        } catch (e) {
          toast(e.message);
        }
      },
      { ariaLabel, disabled: end },
    );
  return [
    arrow('up', -1, tr`Move up`, tr`Move up ${what}`, i === 0, i === 1),
    arrow('down', 1, tr`Move down`, tr`Move down ${what}`, i === length - 1, i === length - 2),
  ];
}
