// Making parts of the page. Values from the server are only ever set as text (textContent), never as HTML.
export const $ = id => document.getElementById(id);
// el('p', { className: 'soft', textContent: 'Hello' }) makes an element; after its properties come its contents.
// Contents that are null are left out, so a part can be written as: condition ? el(…) : null
export function el(tag, properties = {}, ...contents) {
  const e = Object.assign(document.createElement(tag), properties);
  e.append(...contents.filter(x => x != null));
  return e;
}
// New contents for a part of the page, without the ones that are null (the browser would show them as the word "null")
export const fill = (box, ...contents) => box.replaceChildren(...contents.filter(x => x != null));

// Draws a part of the page again only when something it shows has changed, so keyboard focus and scrolling stay when
// the page refreshes itself. shows: everything it is drawn from. make(): its new contents, as a list.
// What had the focus gets it back, by its id, and a text box stays scrolled to where its reader is typing.
export function update(box, shows, make) {
  const signature = JSON.stringify([shows, Lang.now()]);
  if (box.signature === signature) return;
  box.signature = signature;
  const active = document.activeElement,
    focus = box.contains(active) ? active.id : '',
    top = active?.scrollTop;
  fill(box, ...make());
  if (focus) giveFocus(focus, top, true);
}
// The same for a long list, row by row: a row that did not change stays in place. Each row has an id.
export function updateRows(ul, rows, make, empty) {
  const active = document.activeElement,
    focus = ul.contains(active) ? active.id : '',
    top = active?.scrollTop,
    old = new Map([...ul.children].map(li => [li.dataset.k, li]));
  const nodes = rows.map(row => {
    const signature = JSON.stringify(row),
      before = old.get(String(row.id));
    if (before && before.signature === signature) return before;
    const li = make(row);
    li.dataset.k = row.id;
    li.signature = signature;
    return li;
  });
  if (!nodes.length) {
    const first = ul.firstChild;
    nodes.push(first?.className === 'none' && first.textContent === empty ? first : noRows(empty));
  }
  if (nodes.length === ul.children.length && nodes.every((li, i) => li === ul.children[i])) return;
  ul.replaceChildren(...nodes);
  if (focus) giveFocus(focus, top, active.tagName === 'TEXTAREA');
}
function giveFocus(id, top, preventScroll) {
  const part = $(id);
  if (!part) return;
  part.focus({ preventScroll });
  part.scrollTop = top;
}
// What a list says when there is nothing in it
export const noRows = textContent => el('li', { className: 'none', textContent });

/* ---------- parts that many pages have ---------- */
// A label with its box, and a line of explanation under it
export const field = (text, input, hint) =>
  el('label', {}, text, input, hint ? el('small', { className: 'soft', textContent: hint }) : null);
// A drop-down list. choices are [value, text]; chosen is the value that is selected.
export function select(properties, choices, chosen) {
  const list = el('select', properties, ...choices.map(([value, textContent]) => el('option', { value, textContent })));
  if (choices.some(([value]) => String(value) === String(chosen))) list.value = chosen;
  return list;
}
// A button with only a picture (className chooses it, in the CSS). Its name is read out, and shown when pointed at.
export const iconButton = (className, id, label, onclick, more) =>
  el('button', { className, id, ariaLabel: label, title: label, onclick, ...more });
// A link to another site, or to a file, in a new tab
export const newTab = (href, textContent, more) =>
  el('a', { href, target: '_blank', rel: 'noopener', textContent, ...more });
// Saves something made here in the browser (a text or a Blob) as a file. For a name that people typed, use safeName.
export function saveFile(name, contents) {
  const url = URL.createObjectURL(
    contents instanceof Blob ? contents : new Blob([contents], { type: 'text/plain;charset=utf-8' }),
  );
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60e3); // some browsers read it only after a while
}
// What people typed, as a file name that every system accepts
export const safeName = text =>
  [...text.replace(/[\\/:*?"<>|\p{Cc}]/gu, '').replace(/\s+/g, ' ')].slice(0, 120).join('').trim();
// The dialog, or an explanation of the page (tour/box.js), is over the page
export const dialogOpen = () => !!document.querySelector('dialog[open]');
export const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
