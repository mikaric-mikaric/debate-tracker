'use strict';
// Light or dark. Follows the device until someone picks the other theme; that choice is kept in this browser.
// Loaded in the head, so the page never shows in the wrong colours first.
{
  const root = document.documentElement,
    dark = matchMedia('(prefers-color-scheme: dark)'),
    KEY = 'theme';
  const device = () => (dark.matches ? 'dark' : 'light'),
    now = () => root.dataset.theme || device();
  const saved = () => {
    try {
      const t = localStorage.getItem(KEY);
      return t === 'light' || t === 'dark' ? t : null;
    } catch {
      return null;
    }
  };
  // The button is an icon of the theme it switches to: a sun in the dark theme, a moon in the light one. Its name is read out and shown on hover.
  const label = () => {
    for (const b of document.querySelectorAll('.theme')) {
      const to = now() === 'dark' ? 'light' : 'dark',
        name = Lang.t(to === 'light' ? 'Light theme' : 'Dark theme');
      b.dataset.to = to;
      b.ariaLabel = name;
      b.title = name;
    }
  };
  function use(t) {
    if (t) root.dataset.theme = t;
    else delete root.dataset.theme;
    label();
  }
  use(saved());
  document.addEventListener('DOMContentLoaded', label);
  document.addEventListener('lang', label);
  dark.addEventListener('change', label);
  addEventListener('storage', e => {
    if (e.key === KEY || e.key === null) use(saved());
  }); // the same site in another tab
  document.addEventListener('click', e => {
    if (!e.target.closest('.theme')) return;
    const t = now() === 'dark' ? 'light' : 'dark',
      pick = t === device() ? null : t; // back to the device's theme means following it again
    try {
      if (pick) localStorage.setItem(KEY, pick);
      else localStorage.removeItem(KEY);
    } catch {}
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      document.startViewTransition(() => use(pick));
    else use(pick);
  });
}
