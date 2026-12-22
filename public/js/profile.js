// The profile page: name, password, Google account, email reminders and Google Calendar. It opens from the
// person's name in the header (#profile).
import { state, $, api, dialog, el, toast, tr } from './core.js';
import { route } from './main.js';
import { linkBox, sharedLink } from './shared.js';
import { login } from './auth.js';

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

// A private address that Google Calendar subscribes to. It lists what is still ahead.
function calendarPart() {
  const what =
    state.me.role === 'coach'
      ? tr`Your teams' due dates that not every speaker has done, and their planned tournaments.`
      : tr`Your due dates that you have not ticked off, and your planned tournaments.`;
  const toggle = (method, done) =>
    async function () {
      this.disabled = true;
      try {
        await api(method, '/me/calendar');
        toast(done);
        await refresh();
      } catch (e) {
        toast(e.message);
        this.disabled = false;
      }
    };
  if (!state.me.calendar)
    return [
      note(what),
      note(tr`Google Calendar updates it by itself, usually every few hours, so changes show up there later.`),
      el('button', {
        className: 'main',
        id: 'pf-calendar',
        textContent: tr`Connect Google Calendar`,
        onclick: toggle('POST', tr`Calendar link made. Now add it to Google Calendar.`),
      }),
    ];
  const url = `${location.origin}/cal/${state.me.calendar}.ics`,
    google = 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(url.replace(/^https?:/, 'webcal:'));
  return [
    note(what),
    el('a', {
      className: 'button main',
      id: 'pf-cal-add',
      href: google,
      target: '_blank',
      rel: 'noopener',
      textContent: tr`Add to Google Calendar`,
    }),
    linkBox('pf-cal-url', url, tr`Calendar link, for other calendar apps`),
    note(
      tr`Anyone with this link can see these events. Turning it off stops the link from working; remove the calendar in Google Calendar too.`,
    ),
    el('button', {
      className: 'main',
      id: 'pf-cal-off',
      textContent: tr`Turn off the calendar link`,
      onclick: toggle('DELETE', tr`The calendar link is turned off.`),
    }),
  ];
}

// A coach's page of shared debates, materials and files. It gets its link when they first share something.
function libraryPart() {
  if (!state.me.library)
    return [
      note(
        tr`Nothing shared yet. When you share a debate, material or reference file outside the team, it shows on your own page, and its link is here.`,
      ),
    ];
  return [
    note(tr`Everything you share outside your teams is on this page. Send its link to whoever should see it.`),
    el('a', {
      className: 'button main',
      id: 'pf-lib-open',
      href: '#shared/library/' + state.me.library,
      textContent: tr`Open your page`,
    }),
    linkBox('pf-lib-url', sharedLink('library', state.me.library)),
    el('button', {
      className: 'mini',
      id: 'pf-lib-new',
      textContent: tr`New link`,
      onclick: () =>
        dialog(
          tr`Make a new link?`,
          [],
          async () => {
            await api('POST', '/me/library');
            toast(tr`The new link is ready. The old one no longer works.`);
            await refresh();
          },
          {
            text: tr`The old link stops working. Send the new one to the people who should still see your shared materials.`,
            button: tr`New link`,
          },
        ),
    }),
  ];
}

// Deleting the account: a dialog that asks for the password, and whose Delete button only works after 5 seconds
const WAIT = 5;
function deletePart() {
  const coach = state.me.role !== 'speaker';
  const open = () => {
    const pw = state.me.hasPassword;
    dialog(
      tr`Delete your account?`,
      [pw ? ['password', tr`Your password`, 'password'] : ['email', tr`Your email address`, 'email']],
      async v => {
        await api('DELETE', '/me', v);
        state.me = null;
        state.cur = null;
        state.teams = [];
        state.tab = 'upload';
        history.replaceState(null, '', location.pathname);
        login(tr`Your account was deleted.`);
      },
      {
        button: tr`Delete account`,
        text: coach
          ? tr`This cannot be undone. Your account goes, with your speeches, notes and comments, and every team and group you coach, with its debates, materials, files and motions. Your pupils keep their own speeches and records.`
          : tr`This cannot be undone. Your account goes, with your speeches, notes, comments, completed work, skill levels, planned tournaments and records. You leave your teams; a team with nobody left in it is deleted.`,
      },
    );
    // The button counts down, so there is time to think again
    const save = $('save');
    let left = WAIT;
    const step = () => {
      if (!$('dlg').open || $('dt').textContent !== tr`Delete your account?`) return; // closed, or another dialog
      save.disabled = left > 0;
      save.textContent = left > 0 ? tr`Delete account (${left})` : tr`Delete account`;
      if (left-- > 0) setTimeout(step, 1000);
    };
    step();
  };
  return [
    note(
      coach
        ? tr`Deletes your account and the teams and groups you coach, for good.`
        : tr`Deletes your account and everything in it, for good.`,
    ),
    el('button', { className: 'mini danger', id: 'pf-delete', textContent: tr`Delete account`, onclick: open }),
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
      ['speaker', 'coach'].includes(state.me.role) ? section(tr`Google Calendar`, ...calendarPart()) : null,
      state.me.role !== 'speaker' || state.me.library ? section(tr`Shared materials`, ...libraryPart()) : null,
      section(tr`Delete account`, ...deletePart()),
    ),
  );
}
