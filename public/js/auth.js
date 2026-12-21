import { state, $, api, dialog, el, toast, tr } from './core.js';
import { boot } from './main.js';

/* ---------- sign in and passwords ---------- */
document.addEventListener('signed-out', () => login(tr`You were signed out. Sign in again.`));
const field = (id, o) => el('input', { id, ...o });
// One card for both forms: rows are [label, input], go runs when the form is sent
function card(title, text, rows, button, go, other, google) {
  $('nav').hidden = $('notice').hidden = true;
  const err = el('p', { className: 'err', role: 'alert' }),
    b = el('button', { className: 'main', textContent: button });
  const f = el(
    'form',
    { noValidate: true },
    el('h1', { textContent: title }),
    text ? el('p', { textContent: text }) : null,
    ...rows.map(([l, i]) => el('label', {}, l, i)),
    err,
    b,
    google ? googleLink() : null,
    other ? el('button', { type: 'button', className: 'alt', textContent: other[0], onclick: other[1] }) : null,
  );
  f.onsubmit = async e => {
    e.preventDefault();
    b.disabled = true;
    err.textContent = '';
    try {
      await go();
      await boot();
    } catch (x) {
      err.textContent = x.message;
    } finally {
      b.disabled = false;
    }
  };
  $('view').replaceChildren(el('div', { id: 'login' }, f));
  (rows[0]?.[1] || b).focus();
  return err;
} // redraws the current sign-in page in another language
const googleLink = () =>
  state.config?.google
    ? el('a', { className: 'google', href: '/auth/google', textContent: tr`Continue with Google` })
    : null;
const emailField = id =>
  field(id, { type: 'email', autocomplete: 'username', autocapitalize: 'none', spellcheck: false });
export function login(msg) {
  state.again = () => login();
  const u = emailField('u'),
    p = field('p', { type: 'password', autocomplete: 'current-password' });
  card(
    'Debate tracker',
    '',
    [
      [tr`Email`, u],
      [tr`Password`, p],
    ],
    tr`Sign in`,
    () => api('POST', '/login', { email: u.value, password: p.value }),
    [tr`Create an account`, signup],
    true,
  ).textContent = msg || '';
  if (state.config?.mail)
    $('login')
      .querySelector('form')
      .append(
        el('button', {
          type: 'button',
          className: 'alt',
          id: 'forgot',
          textContent: tr`Forgot password?`,
          onclick: () => forgot(u.value),
        }),
      );
}
function forgot(value) {
  state.again = () => forgot('');
  const u = emailField('fe');
  u.value = value;
  card(
    tr`Reset your password`,
    tr`Enter the email you sign in with. You will get a link to choose a new password.`,
    [[tr`Email`, u]],
    tr`Send link`,
    async () => {
      await api('POST', '/forgot', { email: u.value });
      toast(tr`If there is an account with that email, a link is on its way. Check your spam folder too.`);
    },
    [tr`Back to sign in`, () => login()],
  );
}
// Pages opened from a link in an email
export function linkPage([, kind, token]) {
  state.again = () => linkPage([0, kind, token]);
  history.replaceState(null, '', location.pathname); // the link should not stay in the address bar
  state.me = null;
  state.cur = null;
  const back = [tr`Cancel`, () => boot()];
  if (kind === 'confirm')
    return card(
      tr`Confirm your email`,
      tr`This shows that the email address of your Debate tracker account is yours.`,
      [],
      tr`Confirm email`,
      async () => {
        const { email } = await api('POST', '/confirm', { token });
        toast(tr`${email} is confirmed.`);
      },
      back,
    );
  const n = field('rn', { type: 'password', autocomplete: 'new-password' }),
    n2 = field('rn2', { type: 'password', autocomplete: 'new-password' });
  card(
    tr`Choose a new password`,
    tr`Use at least 10 characters. You will be signed out on your other devices.`,
    [
      [tr`New password`, n],
      [tr`Repeat new password`, n2],
    ],
    tr`Save password`,
    async () => {
      if (n.value !== n2.value) throw new Error(tr`The new passwords do not match.`);
      await api('POST', '/reset', { token, password: n.value });
      toast(tr`Your new password is saved.`);
    },
    back,
  );
}
export const linkHash = () => /^#(reset|confirm)-([\w-]+)$/.exec(location.hash);
function signup() {
  state.again = signup;
  const n = field('sn', { autocomplete: 'name' }),
    u = emailField('se'),
    r = el(
      'select',
      { id: 'sr' },
      el('option', { value: 'speaker', textContent: tr`Speaker` }),
      el('option', { value: 'coach', textContent: tr`Coach` }),
    );
  const p = field('sp', { type: 'password', autocomplete: 'new-password' }),
    p2 = field('sp2', { type: 'password', autocomplete: 'new-password' });
  card(
    tr`Create an account`,
    '',
    [
      [tr`Full name`, n],
      [tr`Email`, u],
      [tr`I am a`, r],
      [tr`Password (at least 10 characters)`, p],
      [tr`Repeat password`, p2],
    ],
    tr`Create account`,
    async () => {
      if (p.value !== p2.value) throw new Error(tr`The passwords do not match.`);
      await api('POST', '/signup', {
        name: n.value,
        email: u.value,
        role: r.value,
        password: p.value,
        lang: Lang.now(),
      });
    },
    [tr`I already have an account`, () => login()],
    true,
  );
}
// After Google: choose a role, or connect an account that already uses this email
export async function googleFinish() {
  state.again = googleFinish;
  let p;
  try {
    p = await api('GET', '/google');
  } catch (e) {
    history.replaceState(null, '', location.pathname);
    return login(e.message);
  }
  const back = [
    tr`Cancel`,
    () => {
      history.replaceState(null, '', location.pathname);
      login();
    },
  ];
  const send = async v => {
    await api('POST', '/google', v);
    history.replaceState(null, '', location.pathname);
  };
  if (p.existing) {
    const w = field('gp', { type: 'password', autocomplete: 'current-password' });
    return card(
      tr`Connect Google`,
      tr`There is already an account for ${p.email}. Enter its password once to connect it. After that you can use either way to sign in.`,
      [[tr`Password`, w]],
      tr`Connect`,
      () => send({ password: w.value }),
      back,
    );
  }
  const n = field('gn', { value: p.name, autocomplete: 'name' }),
    r = el(
      'select',
      { id: 'gr' },
      el('option', { value: 'speaker', textContent: tr`Speaker` }),
      el('option', { value: 'coach', textContent: tr`Coach` }),
    );
  card(
    tr`Finish your account`,
    tr`You are signing up with ${p.email}.`,
    [
      [tr`Full name`, n],
      [tr`I am a`, r],
    ],
    tr`Create account`,
    () => send({ name: n.value, role: r.value, lang: Lang.now() }),
    back,
  );
}
export function firstPassword() {
  state.again = firstPassword;
  const mk = (id, autocomplete) => field(id, { type: 'password', autocomplete }),
    c = mk('pc', 'current-password'),
    n = mk('pn', 'new-password'),
    n2 = mk('pn2', 'new-password');
  card(
    tr`Choose your password`,
    tr`Welcome, ${state.me.name}. Replace your temporary password to continue. Use at least 10 characters.`,
    [
      [tr`Temporary password`, c],
      [tr`New password`, n],
      [tr`Repeat new password`, n2],
    ],
    tr`Save password`,
    async () => {
      if (n.value !== n2.value) throw new Error(tr`The new passwords do not match.`);
      await api('POST', '/password', { current: c.value, next: n.value });
    },
  );
}
$('pw').onclick = () =>
  dialog(
    tr`Change password`,
    [
      ['current', tr`Current password`, 'password'],
      ['next', tr`New password (at least 10 characters)`, 'password'],
      ['again', tr`Repeat new password`, 'password'],
    ],
    async v => {
      if (v.next !== v.again) throw new Error(tr`The new passwords do not match.`);
      await api('POST', '/password', v);
      toast(tr`Password changed. Your other devices were signed out.`);
    },
  );
$('notice-send').onclick = async e => {
  e.target.disabled = true;
  try {
    await api('POST', '/me/confirm');
    toast(tr`A new link is on its way to ${state.me.email}. Check your spam folder too.`);
  } catch (x) {
    toast(x.message);
  } finally {
    e.target.disabled = false;
  }
};
$('remind').onclick = () =>
  dialog(
    tr`Email reminders`,
    [
      [
        'on',
        tr`Email me the day before something is due`,
        [
          ['yes', tr`Yes`],
          ['no', tr`No`],
        ],
        state.me.reminders ? 'yes' : 'no',
      ],
    ],
    async v => {
      await api('PUT', '/me/reminders', { on: v.on === 'yes' });
      state.me.reminders = v.on === 'yes';
    },
    {
      text: state.me.verified
        ? tr`Reminders go to ${state.me.email}.`
        : tr`Reminders start once you confirm ${state.me.email}.`,
    },
  );
$('out').onclick = async () => {
  try {
    await api('POST', '/logout');
  } catch (e) {
    return toast(e.message);
  }
  state.me = null;
  state.cur = null;
  state.teams = [];
  state.tab = 'training';
  history.replaceState(null, '', location.pathname);
  login();
};
