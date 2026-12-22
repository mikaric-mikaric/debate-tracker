// The file read on the References tab, under the list. A Markdown file that the reader may change has Edit, which puts
// the editor in place of the text.
import { $, api, el, getText, redraw, refresh, smooth, toast, tr } from '../core.js';
import { markdownEditor } from '../markdown/editor.js';
import { reader } from './files.js';

export const fileUrl = r => `/api/references/${r.id}/file`;

let file = null, // { id, title, type, can, text }
  editor = null, // while the file is edited; kept when the page is drawn again, so typing is never lost
  changes = 0; // counts what happens here, so the tab knows when to draw itself again
export const isReading = r => file?.id === r.id;
export const readingNow = () => [file?.id, changes];
// The file was deleted, or is hidden again
export function stopReading() {
  file = editor = null;
  changes++;
}
export const keepReading = list => file && !list.some(isReading) && stopReading();
const show = focus => {
  changes++;
  redraw();
  $(focus)?.focus({ preventScroll: true });
};

export async function toggleReading(r) {
  if (isReading(r)) return close();
  try {
    const text = await getText(fileUrl(r));
    file = { id: r.id, title: r.title, type: r.type, can: r.can, text };
    editor = null;
    show('ref-close');
    $('ref-view')?.scrollIntoView({ behavior: smooth(), block: 'start' });
  } catch (e) {
    toast(e.message);
  }
}
function close() {
  const { id } = file;
  file = editor = null;
  show('ro-' + id);
}
function edit() {
  editor = markdownEditor('ref-text', file.text, { rows: 18 });
  show('ref-text');
}
function discard() {
  editor = null;
  show('ref-edit');
}
async function save() {
  const text = $('ref-text').value;
  try {
    await api('PUT', `/references/${file.id}/text`, { text });
    file.text = text;
    editor = null;
    changes++;
    toast(tr`Saved.`);
    await refresh();
    $('ref-edit')?.focus();
  } catch (e) {
    toast(e.message);
  }
}

export function readingPart() {
  if (!file) return null;
  const button = (id, textContent, onclick, more) =>
    el('button', { className: 'mini', id, textContent, onclick, ...more });
  const buttons = editor
    ? [button('ref-save', tr`Save`, save, { className: 'main' }), button('ref-discard', tr`Discard changes`, discard)]
    : [
        file.type === 'md' && file.can ? button('ref-edit', tr`Edit`, edit) : null,
        button('ref-close', tr`Close`, close, { ariaLabel: tr`Close ${file.title}` }),
      ];
  return reader('ref-view', file, el('div', { className: 'acts' }, ...buttons), editor);
}
