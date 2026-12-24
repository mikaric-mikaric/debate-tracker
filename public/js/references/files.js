// Files (PDF, Markdown, text) as every page shows them: their kind and size, the buttons to open, read and download them,
// and the text of a file read on the page
import { dec, el, newTab, tr } from '../core.js';
import { markdown } from '../markdown/draw.js';

const kindOf = type => (type === 'pdf' ? 'PDF' : type === 'md' ? 'Markdown' : tr`Text`);
export const sizeOf = bytes =>
  bytes < 1024 * 1024 ? tr`${Math.max(1, Math.round(bytes / 1024))} KB` : tr`${dec((bytes / 1048576).toFixed(1))} MB`;
// "Markdown · 3 KB · notes.md"
export const about = f => `${kindOf(f.type)} · ${sizeOf(f.size)} · ${f.name}`;
// A web address without https:// and www., for the text of a link
export const webName = link => link.replace(/^https?:\/\/(www\.)?/, '').slice(0, 70);

// Open (a PDF, in a new tab) or Read (a text file, on the page), and Download.
// id: of the first button. isOpen, toggle: whether the text is on the page now, and what Read and Close do.
export const fileButtons = (f, url, id, isOpen, toggle) => [
  f.type === 'pdf'
    ? newTab(url, tr`Open`, { className: 'mini', id, ariaLabel: tr`Open ${f.title}` })
    : readButton(f.title, id, isOpen, toggle),
  el('a', {
    className: 'mini',
    id: id + '-save',
    href: url + '?download=1',
    download: f.name,
    textContent: tr`Download`,
    ariaLabel: tr`Download ${f.title}`,
  }),
];
export const readButton = (title, id, isOpen, onclick, className = 'mini') =>
  el('button', { className, id, onclick, ...readName(title, isOpen) });
export const readName = (title, isOpen) => ({
  textContent: isOpen ? tr`Close` : tr`Read`,
  ariaLabel: isOpen ? tr`Close ${title}` : tr`Read ${title}`,
});

// A file read on the page: { title, type, text }. buttons: beside its title. editor: in place of its text.
export const reader = (id, file, buttons, editor) =>
  el(
    'section',
    { className: 'reader', id, ariaLabel: file.title },
    buttons
      ? el('div', { className: 'row' }, el('h3', { textContent: file.title }), buttons)
      : el('h3', { textContent: file.title }),
    editor ||
      (file.type === 'md'
        ? el('div', { className: 'md' }, ...markdown(file.text))
        : el('pre', { className: 'plain', textContent: file.text })),
  );
