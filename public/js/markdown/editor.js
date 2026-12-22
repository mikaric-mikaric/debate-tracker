// A small Markdown editor: the text box, buttons that put Markdown around the selected text, and a preview.
// Markdown reference files and notes are written in it.
import { el, tr } from '../core.js';
import { markdown } from './draw.js';

// Puts marks around the selection, or around a word to replace, which is then selected
function wrap(box, before, after, word) {
  const { selectionStart: from, selectionEnd: to, value } = box,
    inner = value.slice(from, to) || word;
  box.setRangeText(before + inner + after, from, to, 'end');
  box.setSelectionRange(from + before.length, from + before.length + inner.length);
}
// Puts a mark at the start of each selected line: '## ', '- ', '1. ', '> '
function markLines(box, mark) {
  const { selectionStart, selectionEnd, value } = box,
    last = selectionEnd > selectionStart && value[selectionEnd - 1] === '\n' ? selectionEnd - 1 : selectionEnd;
  const from = value.lastIndexOf('\n', selectionStart - 1) + 1,
    end = value.indexOf('\n', last),
    to = end < 0 ? value.length : end;
  const marked = value
    .slice(from, to)
    .split('\n')
    .map((line, i) => (mark === '1. ' ? `${i + 1}. ` : mark) + line)
    .join('\n');
  box.setRangeText(marked, from, to, 'end');
  box.setSelectionRange(from, from + marked.length);
}
const TOOLS = box => [
  ['md-b', tr`Bold`, () => wrap(box, '**', '**', tr`bold text`)],
  ['md-i', tr`Italic`, () => wrap(box, '*', '*', tr`italic text`)],
  ['md-h', tr`Heading`, () => markLines(box, '## ')],
  ['md-ul', tr`List`, () => markLines(box, '- ')],
  ['md-ol', tr`Numbered list`, () => markLines(box, '1. ')],
  ['md-q', tr`Quote`, () => markLines(box, '> ')],
  ['md-a', tr`Link`, () => wrap(box, '[', '](https://)', tr`link text`)],
];

// id: the text box's id. breaks: show single line breaks in the preview, as notes do.
// The buttons have type 'button', because a plain one would send the dialog they are in.
export function markdownEditor(id, text = '', { rows = 12, breaks = false } = {}) {
  const box = el('textarea', { id, rows, value: text, spellcheck: true }),
    preview = el('div', { className: 'md md-preview' + (breaks ? ' breaks' : ''), hidden: true });
  const view = (label, previewing) =>
    el('button', {
      type: 'button',
      textContent: label,
      ariaPressed: String(!previewing),
      onclick: () => show(previewing),
    });
  const write = view(tr`Write`, false),
    look = view(tr`Preview`, true);
  function show(previewing) {
    box.hidden = previewing;
    preview.hidden = !previewing;
    write.ariaPressed = String(!previewing);
    look.ariaPressed = String(previewing);
    if (!previewing) return;
    preview.replaceChildren(
      ...(box.value.trim()
        ? markdown(box.value, breaks)
        : [el('p', { className: 'soft', textContent: tr`Nothing yet.` })]),
    );
  }
  const tools = TOOLS(box).map(([className, label, use]) =>
    el('button', {
      type: 'button',
      className: 'md-tool ' + className,
      title: label,
      ariaLabel: label,
      onclick: () => {
        if (box.hidden) show(false);
        use();
        box.focus();
      },
    }),
  );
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
    preview,
  );
}
// A field of dialog() for a note: its text box gets the id that the dialog reads the value from
export const noteField = (label, rows) => (id, value) =>
  el(
    'div',
    { className: 'md-field' },
    el('label', { htmlFor: id, textContent: label }),
    markdownEditor(id, value ?? '', { breaks: true, rows }),
  );
