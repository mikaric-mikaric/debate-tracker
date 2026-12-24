// Signing in, creating an account, and asking for a link when the password is forgotten.
// state.again draws the open card again when the language changes; main.js puts back what was typed.
import { $, api, el, forgetReader, restart, state, toast, tr } from '../core.js';
import { card, emailBox, nameBox, newPassword, oldPassword, roleBox } from './card.js';

export function login(message = '') {
  state.again = () => login();
  const email = emailBox('u'),
    password = oldPassword('p');
  card({
    guest: true,
    title: 'Debate tracker',
    rows: [
      [tr`Email`, email],
      [tr`Password`, password],
    ],
    button: tr`Sign in`,
    send: () => api('POST', '/login', { email: email.value, password: password.value }),
    other: [tr`Create an account`, signup],
    google: true,
  }).textContent = message;
  if (state.config?.mail)
    $('login')
      .querySelector('form')
      .append(
        el('button', {
          type: 'button',
          className: 'alt',
          id: 'forgot',
          textContent: tr`Forgot password?`,
          onclick: () => forgot(email.value),
        }),
      );
}

function forgot(value = '') {
  state.again = () => forgot();
  const email = emailBox('fe', value);
  card({
    guest: true,
    title: tr`Reset your password`,
    text: tr`Enter the email you sign in with. You will get a link to choose a new password.`,
    rows: [[tr`Email`, email]],
    button: tr`Send link`,
    send: async () => {
      await api('POST', '/forgot', { email: email.value });
      toast(tr`If there is an account with that email, a link is on its way. Check your spam folder too.`);
    },
    other: [tr`Back to sign in`, () => login()],
  });
}

function signup() {
  state.again = signup;
  const name = nameBox('sn'),
    email = emailBox('se'),
    role = roleBox('sr'),
    password = newPassword('sp'),
    again = newPassword('sp2');
  card({
    guest: true,
    title: tr`Create an account`,
    rows: [
      [tr`Full name`, name],
      [tr`Email`, email],
      [tr`I am a`, role],
      [tr`Password (at least 10 characters)`, password],
      [tr`Repeat password`, again],
    ],
    button: tr`Create account`,
    send: async () => {
      if (password.value !== again.value) throw new Error(tr`The passwords do not match.`);
      await api('POST', '/signup', {
        name: name.value,
        email: email.value,
        role: role.value,
        password: password.value,
        lang: Lang.now(),
      });
    },
    other: [tr`I already have an account`, () => login()],
    google: true,
  });
}

// After signing out: what everyone sees who is not signed in
export function leave(message) {
  forgetReader();
  history.replaceState(null, '', location.pathname);
  restart();
  if (message) toast(message);
}
// The server says this browser is not signed in any more. The address stays, so signing in again opens the same page.
document.addEventListener('signed-out', () => {
  state.me = state.cur = null;
  if ($('dlg').open) $('dlg').close();
  login(tr`You were signed out. Sign in again.`);
});
