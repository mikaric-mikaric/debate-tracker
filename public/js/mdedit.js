// A small Markdown editor: buttons that put Markdown around the selected text, a preview, and the text box itself.
// It is used for Markdown reference files and for notes. What was typed only ever goes into the page as text.
import { el, tr } from './core.js';
import { markdown } from './files.js';

// Puts marks around the selection (or around a placeholder word, which is then selected)
function wrap(box, before, after, word) {
  const { selectionStart: a, selectionEnd: b, value } = box,
    inner = value.slice(a, b) || word;
  box.setRangeText(before + inner + after, a, b, 'end');
  box.setSelectionRange(a + before.length, a + before.length + inner.length);
}
// Puts a mark at the start of each selected line: '## ', '- ', '1. ', '> '
function lines(box, mark) {
  const { selectionStart: a, selectionEnd: b, value } = box,
    from = value.lastIndexOf('\n', a - 1) + 1,
    to = b > a && value[b - 1] === '\n' ? b - 1 : b,
    end = value.indexOf('\n', to) < 0 ? value.length : value.indexOf('\n', to),
    part = value
      .slice(from, end)
      .split('\n')
      .map((l, i) => (mark === '1. ' ? `${i + 1}. ` : mark) + l)
      .join('\n');
  box.setRangeText(part, from, end, 'end');
  box.setSelectionRange(from, from + part.length);
}

// id: the text box's id. breaks: show single line breaks in the preview, as notes do.
export function mdEditor(id, text = '', { rows = 12, breaks = false } = {}) {
  const box = el('textarea', { id, rows, value: text, spellcheck: true }),
    view = el('div', { className: 'md md-preview' + (breaks ? ' breaks' : ''), hidden: true });
  const tool = (cls, label, fn) =>
    el('button', {
      type: 'button', // inside a dialog's form, a plain button would send it
      className: 'md-tool ' + cls,
      title: label,
      ariaLabel: label,
      onclick: () => {
        if (box.hidden) show(false);
        fn();
        box.focus();
      },
    });
  const tools = [
    tool('md-b', tr`Bold`, () => wrap(box, '**', '**', tr`bold text`)),
    tool('md-i', tr`Italic`, () => wrap(box, '*', '*', tr`italic text`)),
    tool('md-h', tr`Heading`, () => lines(box, '## ')),
    tool('md-ul', tr`List`, () => lines(box, '- ')),
    tool('md-ol', tr`Numbered list`, () => lines(box, '1. ')),
    tool('md-q', tr`Quote`, () => lines(box, '> ')),
    tool('md-a', tr`Link`, () => wrap(box, '[', '](https://)', tr`link text`)),
  ];
  const tab = (label, preview) =>
    el('button', { type: 'button', textContent: label, ariaPressed: String(!preview), onclick: () => show(preview) });
  const write = tab(tr`Write`, false),
    look = tab(tr`Preview`, true);
  function show(preview) {
    box.hidden = preview;
    view.hidden = !preview;
    write.ariaPressed = String(!preview);
    look.ariaPressed = String(preview);
    if (preview) {
      const blocks = markdown(box.value, breaks);
      view.replaceChildren(
        ...(box.value.trim() ? blocks : [el('p', { className: 'soft', textContent: tr`Nothing yet.` })]),
      );
    }
  }
  return el(
    'div',
    { className: 'md-edit' },
    el(
      'div',
      { className: 'md-bar' },
      el('div', { className: 'tabs', role: 'group', ariaLabel: tr`Editor` }, write, look),
      el('div', { className: 'md-tools', role: 'group', ariaLabel: tr`Formatting` }, ...tools),
    ),
    box,
    view,
  );
}
// For dialog(): a field that is a Markdown editor. Its text box has the id the dialog reads the value from.
export const mdField = (label, o) => (id, value) =>
  el('div', { className: 'md-field' }, el('label', { htmlFor: id, textContent: label }), mdEditor(id, value ?? '', o));
