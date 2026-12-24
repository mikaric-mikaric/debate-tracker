// The card that every page before signing in uses: a title, a few boxes and one button
import { $, el, field, restart, select, state, tr } from '../core.js';
import { bareHeader, guestHeader } from '../guest/header.js';

// rows: [label, box]. send() runs when the form is sent; after it, the page starts again.
// other: [text, function] for a second button. google: also offer Continue with Google.
// guest: the menu for people who are not signed in stays, for cards that only they see.
// Gives the place for a message, which is also where a problem with sending shows.
export function card({ title, text, rows = [], button, send, other, google, guest = false }) {
  if (guest) guestHeader();
  else bareHeader();
  const message = el('p', { className: 'err', role: 'alert' }),
    go = el('button', { className: 'main', textContent: button });
  const form = el(
    'form',
    { noValidate: true },
    el('h1', { textContent: title }),
    text ? el('p', { textContent: text }) : null,
    ...rows.map(([label, box]) => field(label, box)),
    message,
    go,
    google && state.config?.google
      ? el('a', { className: 'google', href: '/auth/google', textContent: tr`Continue with Google` })
      : null,
    other ? el('button', { type: 'button', className: 'alt', textContent: other[0], onclick: other[1] }) : null,
  );
  form.onsubmit = async e => {
    e.preventDefault();
    go.disabled = true;
    message.textContent = '';
    try {
      await send();
      await restart();
    } catch (x) {
      message.textContent = x.message;
    } finally {
      go.disabled = false;
    }
  };
  $('view').replaceChildren(el('div', { id: 'login' }, form));
  (rows[0]?.[1] || go).focus();
  return message;
}

/* ---------- the boxes ---------- */
export const nameBox = (id, value = '') => el('input', { id, value, autocomplete: 'name' });
export const emailBox = (id, value = '') =>
  el('input', { id, value, type: 'email', autocomplete: 'username', autocapitalize: 'none', spellcheck: false });
// A new password, or the one the account already has
export const newPassword = id => el('input', { id, type: 'password', autocomplete: 'new-password' });
export const oldPassword = id => el('input', { id, type: 'password', autocomplete: 'current-password' });
export const roleBox = id =>
  select({ id }, [
    ['speaker', tr`Speaker`],
    ['coach', tr`Coach`],
  ]);
// A new password is typed twice
export function same(box, again) {
  if (box.value !== again.value) throw new Error(tr`The new passwords do not match.`);
}
