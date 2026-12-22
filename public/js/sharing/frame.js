// What the shared pages have around them. People who are not signed in see them without the menu, with a Sign in button.
import { $, el, fill, state, tr } from '../core.js';
import { login } from '../account/signin.js';

const RETURN = 'after-sign-in';
// Signing in from a shared page comes back to it, also through Google
export function signIn() {
  try {
    sessionStorage.setItem(RETURN, location.hash);
  } catch {}
  login();
}
// The shared page to come back to, once
export function returnTo() {
  try {
    const hash = sessionStorage.getItem(RETURN);
    sessionStorage.removeItem(RETURN);
    return /^#shared\//.test(hash) ? hash : null;
  } catch {
    return null;
  }
}

export function frame(...contents) {
  if (!state.me) $('nav').hidden = $('notice').hidden = true;
  const page = el('main', { className: 'in shared', id: 'public' });
  fill(
    page,
    state.me
      ? null
      : el(
          'div',
          { className: 'row public-top' },
          el('strong', { className: 'brand', textContent: 'Debate tracker' }),
          el('button', { className: 'mini', id: 'public-in', textContent: tr`Sign in`, onclick: signIn }),
        ),
    ...contents,
  );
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
