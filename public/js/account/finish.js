// Cards that finish an account: after a link in an email, after signing up with Google, and after a temporary password
import { api, restart, state, toast, tr } from '../core.js';
import { card, nameBox, newPassword, oldPassword, roleBox, same } from './card.js';
import { login } from './signin.js';

const clearAddress = () => history.replaceState(null, '', location.pathname);

/* ---------- links from emails: #confirm-… and #reset-… ---------- */
export const emailLink = () => /^#(reset|confirm)-([\w-]+)$/.exec(location.hash);
export function openEmailLink([, kind, token]) {
  state.again = () => openEmailLink([null, kind, token]);
  clearAddress(); // the link should not stay in the address bar
  state.me = state.cur = null;
  const other = [tr`Cancel`, restart];
  if (kind === 'confirm')
    return card({
      title: tr`Confirm your email`,
      text: tr`This shows that the email address of your Debate tracker account is yours.`,
      button: tr`Confirm email`,
      send: async () => {
        const { email } = await api('POST', '/confirm', { token });
        toast(tr`${email} is confirmed.`);
      },
      other,
    });
  const password = newPassword('rn'),
    again = newPassword('rn2');
  card({
    title: tr`Choose a new password`,
    text: tr`Use at least 10 characters. You will be signed out on your other devices.`,
    rows: [
      [tr`New password`, password],
      [tr`Repeat new password`, again],
    ],
    button: tr`Save password`,
    send: async () => {
      same(password, again);
      await api('POST', '/reset', { token, password: password.value });
      toast(tr`Your new password is saved.`);
    },
    other,
  });
}

/* ---------- after Google (#google): connect an account that already uses this email, or choose a role ---------- */
export async function finishGoogle() {
  state.again = finishGoogle;
  let person;
  try {
    person = await api('GET', '/google');
  } catch (e) {
    clearAddress();
    return login(e.message);
  }
  const send = async values => {
    await api('POST', '/google', values);
    clearAddress();
  };
  const other = [
    tr`Cancel`,
    () => {
      clearAddress();
      login();
    },
  ];
  if (person.existing) {
    const password = oldPassword('gp');
    return card({
      title: tr`Connect Google`,
      text: tr`There is already an account for ${person.email}. Enter its password once to connect it. After that you can use either way to sign in.`,
      rows: [[tr`Password`, password]],
      button: tr`Connect`,
      send: () => send({ password: password.value }),
      other,
    });
  }
  const name = nameBox('gn', person.name),
    role = roleBox('gr');
  card({
    title: tr`Finish your account`,
    text: tr`You are signing up with ${person.email}.`,
    rows: [
      [tr`Full name`, name],
      [tr`I am a`, role],
    ],
    button: tr`Create account`,
    send: () => send({ name: name.value, role: role.value, lang: Lang.now() }),
    other,
  });
}

/* ---------- a temporary password from the admin is replaced at the first sign-in ---------- */
export function firstPassword() {
  state.again = firstPassword;
  const current = oldPassword('pc'),
    password = newPassword('pn'),
    again = newPassword('pn2');
  card({
    title: tr`Choose your password`,
    text: tr`Welcome, ${state.me.name}. Replace your temporary password to continue. Use at least 10 characters.`,
    rows: [
      [tr`Temporary password`, current],
      [tr`New password`, password],
      [tr`Repeat new password`, again],
    ],
    button: tr`Save password`,
    send: async () => {
      same(password, again);
      await api('POST', '/password', { current: current.value, next: password.value });
    },
  });
}
