// The page has one dialog, for adding, changing and confirming. This fills it in, and sends it.
import { $, el, field, select } from './dom.js';
import { tr } from './text.js';
import { teamBoxes, ticked } from './teams.js';

let submit = null, // what Save does
  opener = null, // what had focus when the dialog opened, and the part of the page it was in
  home = null;

/* ---------- opening it ---------- */
// fields: [name, label, kind, value]. kind is one of:
//   'text', 'url', 'email', 'date', 'password', or 'area' for several lines
//   a list of [value, text] to choose from
//   { suggest: [names] }: type freely, or pick from a list that also matches what is typed
//   'teams' (the teams and groups the reader runs) or 'only-teams' (without groups, for skills)
//   a function (id, value) that makes the field itself, such as the Markdown editor
// save(values) gets { name: value } and sends it. When it throws, the dialog stays open with the message.
// more: { text, button, single }: a text above the fields, the name of the button, no Cancel button
export function dialog(title, fields, save, { text = '', button = tr`Save`, single = false } = {}) {
  submit = async () => {
    const values = {};
    for (const [name, , kind] of fields) values[name] = picksTeams(kind) ? ticked($('fields')) : $('f-' + name).value;
    await save(values);
  };
  if (!$('dlg').open) {
    opener = document.activeElement === document.body ? null : document.activeElement;
    home = opener?.closest('section, main, header'); // found now, while the opener is still in the page
  }
  $('dt').textContent = title;
  $('dtext').textContent = text;
  $('dtext').hidden = !text;
  $('err').textContent = '';
  $('save').textContent = button;
  $('cancel').hidden = single;
  $('fields').replaceChildren(...fields.map(dialogField));
  if (!$('dlg').open) $('dlg').showModal();
  ($('fields').querySelector('input,textarea,select') || $('save')).focus();
}
const picksTeams = kind => kind === 'teams' || kind === 'only-teams';
function dialogField([name, label, kind, value]) {
  const id = 'f-' + name;
  if (picksTeams(kind)) return teamBoxes(kind === 'only-teams', id);
  if (typeof kind === 'function') return kind(id, value);
  if (Array.isArray(kind)) return field(label, select({ id }, kind, value));
  if (kind.suggest) {
    const input = el('input', { type: 'text', id, autocomplete: 'off', spellcheck: false, value: value ?? '' }),
      list = el('datalist', { id: 'l-' + name }, ...kind.suggest.map(value => el('option', { value })));
    input.setAttribute('list', list.id);
    return el('label', {}, label, input, list);
  }
  if (kind === 'area')
    // lists of pupils get more room
    return field(label, el('textarea', { id, rows: /^(emails|speakers)$/.test(name) ? 6 : 3, value: value ?? '' }));
  return field(
    label,
    el('input', {
      id,
      type: ['password', 'date'].includes(kind) ? kind : 'text',
      inputMode: ['url', 'email'].includes(kind) ? kind : 'text',
      autocomplete: kind !== 'password' ? 'off' : name === 'current' ? 'current-password' : 'new-password',
      value: value ?? '',
    }),
  );
}
export const confirmDelete = (title, text, remove) => dialog(title, [], remove, { text, button: tr`Delete` });

// Edit and Delete beside one thing in a list. What they act on is in their names, for screen readers: "Edit THW ban zoos".
export const editButton = (id, what, onclick, ariaLabel = tr`Edit ${what}`) =>
  el('button', { className: 'mini ed', id, textContent: tr`Edit`, ariaLabel, onclick });
export const deleteButton = (id, what, onclick, ariaLabel = tr`Delete ${what}`) =>
  el('button', { className: 'mini', id, textContent: tr`Delete`, ariaLabel, onclick });

/* ---------- sending and closing it ---------- */
$('form').onsubmit = async e => {
  e.preventDefault();
  if ($('save').disabled) return;
  const sending = submit;
  $('save').disabled = true;
  $('err').textContent = '';
  try {
    await sending();
    if (submit === sending) $('dlg').close(); // else it already shows something new
  } catch (x) {
    $('err').textContent = x.message;
  } finally {
    $('save').disabled = false;
  }
};
$('cancel').onclick = () => $('dlg').close();
$('dlg').addEventListener('close', () => {
  submit = null;
  $('fields').replaceChildren();
  $('dtext').textContent = '';
  const from = opener,
    part = home;
  opener = home = null;
  setTimeout(() => giveFocusBack(from, part));
});
// The browser gives focus back to what opened the dialog. When that was drawn again or deleted meanwhile, focus goes to
// the same button drawn again, else to the first button where it was, else to the page's heading.
function giveFocusBack(from, part) {
  const active = document.activeElement;
  if (active && active !== document.body && active.isConnected && !$('dlg').contains(active)) return;
  const to =
    (from?.isConnected && from) ||
    (from?.id && $(from.id)) ||
    (part?.isConnected && part.querySelector('button:not([disabled]), a[href], input, select, textarea'));
  if (to) return to.focus();
  const heading = $('view').querySelector('h1, h2');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus();
}
