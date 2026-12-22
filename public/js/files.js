// Reference files, as the References tab and the shared page of materials show them: their kind and size,
// reading a text file into the page, and drawing Markdown. Text from a file is only ever set as text, never as HTML.
import { dec, el, tr } from './core.js';
import { parse } from './markdown.js';

export const kindOf = t => (t === 'pdf' ? 'PDF' : t === 'md' ? 'Markdown' : tr`Text`);
export const sizeOf = b =>
  b < 1024 * 1024 ? tr`${Math.max(1, Math.round(b / 1024))} KB` : tr`${dec((b / 1048576).toFixed(1))} MB`;
// "Markdown · 3 KB · notes.md"
export const about = r => `${kindOf(r.type)} · ${sizeOf(r.size)} · ${r.name}`;

// The text of a Markdown or text file, for reading it on the page
export async function readText(url) {
  let res;
  try {
    res = await fetch(url);
  } catch {
    throw new Error(tr`Could not reach the server. Check your connection and try again.`);
  }
  if (!res.ok) throw new Error(Lang.error((await res.json().catch(() => ({}))).error || tr`Something went wrong.`));
  return res.text();
}

const span = x =>
  typeof x === 'string'
    ? x
    : x.t === 'a'
      ? el('a', { href: x.href, target: '_blank', rel: 'noopener', textContent: x.text })
      : el(x.t, { textContent: x.text });
const line = text => text.map(span);
// Headings start below the tab's own headings
function block(b) {
  if (b.t === 'h') return el('h' + Math.min(6, b.level + 2), {}, ...line(b.text));
  if (b.t === 'p') return el('p', {}, ...line(b.text));
  if (b.t === 'ul' || b.t === 'ol') return el(b.t, {}, ...b.items.map(i => el('li', {}, ...line(i))));
  if (b.t === 'quote') return el('blockquote', {}, ...b.paras.map(p => el('p', {}, ...line(p))));
  if (b.t === 'pre') return el('pre', {}, el('code', { textContent: b.text }));
  return el('hr');
}
export const markdown = (text, breaks) => parse(text, breaks).map(block);

// A note written in Markdown, with its line breaks kept
export const mdNote = (text, className = 'note') =>
  el('div', { className: className + ' md breaks' }, ...markdown(text, true));
// A file read on the page: { title, type, text }, with optional buttons (close, edit), or an editor in place of the text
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
