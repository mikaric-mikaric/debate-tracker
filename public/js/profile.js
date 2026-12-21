// The profile page: name, password, Google account, email reminders and Google Calendar. It opens from the
// person's name in the header (#profile).
import { state, $, api, dialog, el, toast, tr } from './core.js';
import { route } from './main.js';

// Messages for the address Google sends the person back to after connecting
export const googleBack = hash =>
  ({
    '#google-connected': tr`Your Google account is connected. You can now sign in with Google too.`,
    '#google-other-email': tr`Use the Google account with the same email as this account.`,
    '#google-taken': tr`That Google account is already connected to a different account.`,
    '#google-link-failed': tr`Connecting Google did not work. Try again.`,
  })[hash];

async function refresh() {
  const r = await api('GET', '/me');
  state.me = r.user;
  state.teams = r.teams;
  await route();
}

const section = (title, ...rest) => el('section', { className: 'pf' }, el('h2', { textContent: title }), ...rest);
const note = textContent => el('p', { className: 'soft', textContent });

function nameForm() {
  const input = el('input', {
      type: 'text',
      id: 'pf-name',
      autocomplete: 'name',
      maxLength: 100,
      value: state.me.name,
    }),
    err = el('p', { className: 'err', role: 'alert' });
  return el(
    'form',
    {
      className: 'pf-row',
      onsubmit: async e => {
        e.preventDefault();
        err.textContent = '';
        try {
          await api('PUT', '/me/name', { name: input.value });
          toast(tr`Name saved.`);
          await refresh();
        } catch (x) {
          err.textContent = x.message;
        }
      },
    },
    el('label', {}, tr`Full name`, input),
    el('button', { className: 'main', id: 'pf-name-save', textContent: tr`Save name` }),
    err,
  );
}

function passwordPart() {
  const has = state.me.hasPassword;
  return [
    note(
      has
        ? tr`Changing it signs you out on your other devices.`
        : tr`You signed up with Google, so this account has no password yet. With one, you can also sign in with your email.`,
    ),
    el('button', {
      className: 'main',
      id: 'pw',
      textContent: has ? tr`Change password` : tr`Set a password`,
      onclick: () =>
        dialog(
          has ? tr`Change password` : tr`Set a password`,
          [
            ...(has ? [['current', tr`Current password`, 'password']] : []),
            ['next', tr`New password (at least 10 characters)`, 'password'],
            ['again', tr`Repeat new password`, 'password'],
          ],
          async v => {
            if (v.next !== v.again) throw new Error(tr`The new passwords do not match.`);
            await api('POST', '/password', v);
            toast(has ? tr`Password changed. Your other devices were signed out.` : tr`Password set.`);
            await refresh();
          },
        ),
    }),
  ];
}

function googlePart() {
  if (state.me.google)
    return [
      note(tr`Connected. You can sign in with Google.`),
      state.me.hasPassword ? null : note(tr`Set a password above before you disconnect Google.`),
      el('button', {
        className: 'main',
        id: 'pf-google-off',
        textContent: tr`Disconnect Google`,
        disabled: !state.me.hasPassword,
        onclick: async () => {
          try {
            await api('DELETE', '/me/google');
            toast(tr`Google is disconnected. Sign in with your email and password.`);
            await refresh();
          } catch (e) {
            toast(e.message);
          }
        },
      }),
    ];
  return [
    note(tr`Not connected. Use the Google account with the email ${state.me.email}.`),
    el('a', {
      className: 'button main',
      id: 'pf-google-on',
      href: '/auth/google/link',
      textContent: tr`Connect Google`,
    }),
  ];
}

function remindersPart() {
  const on = state.me.reminders;
  return [
    note(
      on
        ? state.me.verified
          ? tr`On. Reminders go to ${state.me.email}.`
          : tr`On. Reminders start once you confirm ${state.me.email}.`
        : tr`Off.`,
    ),
    el('button', {
      className: 'main',
      id: 'remind',
      textContent: on ? tr`Turn off` : tr`Turn on`,
      onclick: async () => {
        try {
          await api('PUT', '/me/reminders', { on: !on });
          await refresh();
        } catch (e) {
          toast(e.message);
        }
      },
    }),
  ];
}

export function profileView() {
  const speaker = state.me.role === 'speaker';
  $('view').replaceChildren(
    el(
      'main',
      { className: 'in panel profile' },
      el('h1', { textContent: tr`Your profile` }),
      section(tr`Name`, nameForm(), note(tr`Email: ${state.me.email}`)),
      section(tr`Password`, ...passwordPart()),
      state.config.google ? section(tr`Google account`, ...googlePart()) : null,
      state.config.mail && speaker
        ? section(tr`Email reminders`, note(tr`An email the day before something is due.`), ...remindersPart())
        : null,
      section(
        tr`Google Calendar`,
        note(tr`Add your tournaments and due dates to your Google Calendar.`),
        el('button', {
          className: 'main',
          id: 'pf-calendar',
          textContent: tr`Connect Google Calendar`,
          onclick: () => toast(tr`Coming soon. Google Calendar cannot be connected yet.`),
        }),
      ),
    ),
  );
}
