// The row of tabs. The first ones, Upload speech and Timer, stay in view; the others scroll sideways when they do not fit, with arrows at the ends.
import { $, dialogOpen, el, iconButton, smooth, tr } from '../core.js';

// fixed: how many stay in view. press(tab): what a button does
export function tabRow(tabs, fixed, press) {
  const buttons = tabs.map((tab, i) => {
    const button = el('button', {
      id: 'view-' + tab.name,
      textContent: tab.title(),
      className: i < fixed ? 'fixed' : '',
      onclick: () => press(tab),
    });
    button.dataset.v = tab.name;
    return button;
  });
  const strip = el('div', { className: 'tab-strip', id: 'tab-strip' }, ...buttons.slice(fixed));
  const arrow = (way, label, by) =>
    iconButton(
      'strip-arrow arrow ' + way,
      'tabs-' + way,
      label,
      () => strip.scrollBy({ left: by * strip.clientWidth * 0.7, behavior: smooth() }),
      { hidden: true },
    );
  const back = arrow('prev', tr`Earlier tabs`, -1),
    more = arrow('next', tr`More tabs`, 1);
  // An arrow shows only while there are tabs hidden on its side
  const showArrows = () => {
    back.hidden = strip.scrollLeft <= 1;
    more.hidden = strip.scrollLeft >= strip.scrollWidth - strip.clientWidth - 1;
  };
  strip.onscroll = showArrows;
  new ResizeObserver(showArrows).observe(strip);
  return el(
    'div',
    { className: 'views', id: 'views', role: 'group', ariaLabel: tr`View` },
    el('div', { className: 'tabs-fixed' }, ...buttons.slice(0, fixed)),
    back,
    strip,
    more,
  );
}

let marked = null; // the button of the open tab
export function markTab(name) {
  for (const button of $('views').querySelectorAll('[data-v]'))
    button.setAttribute('aria-pressed', button.dataset.v === name);
  const button = $('view-' + name);
  if (button !== marked) bringIntoRow(button);
  marked = button;
}
// Scrolls only the row, so the page does not move up or down. An arrow that appears takes a part of the row, so the arrows
// are put right before looking whether the tab is in view, and again after scrolling.
function bringIntoRow(button) {
  const strip = $('tab-strip');
  if (!strip.contains(button)) return;
  strip.onscroll();
  const tab = button.getBoundingClientRect(),
    row = strip.getBoundingClientRect();
  if (tab.left >= row.left && tab.right <= row.right) return;
  strip.scrollLeft += tab.left - row.left - (row.width - tab.width) / 2;
  strip.onscroll();
}

// On a phone the header of the team fills most of the screen, so the page moves down past it, to what the tab is for.
// It goes by the end of that header, because the tab itself still slides into place at this moment.
export function pastHeader() {
  if (!matchMedia('(max-width: 760px)').matches || dialogOpen()) return; // an explanation scrolls the page itself
  scrollBy({ top: $('views').closest('header').getBoundingClientRect().bottom, behavior: smooth() });
}
