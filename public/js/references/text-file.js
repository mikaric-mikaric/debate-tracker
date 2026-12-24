// A Markdown or text file that is open on the page: its text, and the editor in its place while it is changed. The
// References tab (reading.js) and the learning materials on the Training tab (training/texts.js) both show files with it.
import { $, api, el, getText, refresh, state, toast, tr } from '../core.js';
import { markdownEditor } from '../markdown/editor.js';
import { reader } from './files.js';

const open = new Set(); // every file that is open, on either tab
let changes = 0; // counts what happens to them, so a part of the page knows when to draw itself again
export const textChanges = () => changes;

// ref: the number of the reference file. url: where its text is. can: whether the reader may change it.
// The file stays open while the reader looks at another team, so it remembers the team, and who opened it.
export async function openFile({ ref, title, type, url, can }) {
  const file = {
    ref,
    title,
    type,
    url,
    can,
    team: state.cur.id,
    user: state.me.id,
    editor: null,
    box: null,
    before: '',
  };
  file.text = await getText(url);
  open.add(file);
  changes++;
  return file;
}
export function closeFile(file) {
  if (open.delete(file)) changes++;
}
// Someone else signed in on this page since: what the person before them typed is not theirs to see
export const isMine = file => file.user === state.me?.id;
// Whether a file may be closed: not while something typed in it is not saved. A message then says so.
export function mayClose(file) {
  if (!file?.editor || file.box.value === file.before) return true;
  toast(tr`Save or discard your changes first.`);
  return false;
}

// Puts the editor in place of the text. id: of its text box
export async function editFileText(file, id) {
  if (file.editor) return;
  try {
    const text = await getText(file.url); // again, because someone may have changed it since it was opened
    if (!open.has(file) || file.editor) return;
    file.text = text;
  } catch (e) {
    return toast(e.message);
  }
  const box = { rows: 18, spellcheck: true };
  file.editor =
    file.type === 'md'
      ? markdownEditor(id, file.text, box)
      : el('div', { className: 'md-edit' }, el('textarea', { id, value: file.text, ...box }));
  file.box = file.editor.querySelector('textarea');
  file.box.ariaLabel = file.title;
  file.before = file.box.value; // the browser may write the ends of lines in another way
  changes++;
}
function stopEditing(file) {
  file.editor = file.box = null;
  changes++;
}
async function save(file, show, editId) {
  const text = file.box.value;
  if (file.box.readOnly) return; // it is being saved already
  file.box.readOnly = true;
  try {
    await api('PUT', `/references/${file.ref}/text`, { text });
  } catch (e) {
    if (file.box) file.box.readOnly = false;
    return toast(e.message);
  }
  stopEditing(file);
  for (const other of open) if (other.ref === file.ref) other.text = text; // it may be open on the other tab too
  toast(tr`Saved.`);
  show(editId);
  await refresh();
}

// The open file as a part of the page. id: the start of the ids in it.
// show(focus): draws the page again, then gives the focus to the part with that id. more: other buttons beside Edit
export function openPart(file, id, show, ...more) {
  const button = (name, textContent, onclick, className = 'mini') =>
    el('button', { className, id: `${id}-${name}`, textContent, onclick });
  const edit = async () => {
    await editFileText(file, id + '-text');
    if (file.editor) show(id + '-text');
  };
  const discard = () => {
    stopEditing(file);
    show(id + '-edit');
  };
  const buttons = file.editor
    ? [
        button('save', tr`Save`, () => save(file, show, id + '-edit'), 'main'),
        button('discard', tr`Discard changes`, discard),
      ]
    : [file.can ? button('edit', tr`Edit`, edit) : null, ...more].filter(Boolean);
  return reader(id + '-view', file, buttons.length ? el('div', { className: 'acts' }, ...buttons) : null, file.editor);
}
// Gives the focus to a part of the page without moving the page
export const focusOn = id => $(id)?.focus({ preventScroll: true });
