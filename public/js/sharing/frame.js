// What the shared pages have around them. People who are not signed in see the header for guests.
import { $, el, fill, state, tr } from '../core.js';
import { signIn } from '../account/return.js';
import { guestHeader } from '../guest/header.js';

export function frame(...contents) {
  if (!state.me) guestHeader();
  const page = el('main', { className: 'in shared', id: 'public' });
  fill(page, ...contents);
  $('view').replaceChildren(page);
}
// The page could not be shown: it needs signing in, or the link does not work
export function problem(title, e) {
  frame(
    el('h1', { textContent: title }),
    e.status === 401
      ? el('p', { textContent: tr`This is shared only with people signed in to this site.` })
      : el('p', {
          className: 'empty',
          textContent:
            e.status === 404 ? tr`This link does not work. It may have been turned off or replaced.` : e.message,
        }),
    e.status === 401
      ? el('button', { className: 'main', id: 'public-sign', textContent: tr`Sign in`, onclick: signIn })
      : null,
  );
}
