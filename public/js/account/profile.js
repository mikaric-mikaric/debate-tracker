// The profile page (#profile): name, password, Google account, email reminders, Google Calendar, the page of shared
// materials, the tutorial, and deleting the account. It opens from the person's name at the top of the page.
import { $, api, dialog, el, field, fill, newTab, refresh, state, toast, tr } from '../core.js';
import { linkBox, sharedLink } from '../sharing/share.js';
import { startTutorial } from '../tour/tutorial.js';
import { deletePart } from './delete.js';

// Messages for the address that Google sends the person back to after connecting
export const googleBack = hash =>
  ({
    '#google-connected': tr`Your Google account is connected. You can now sign in with Google too.`,
    '#google-other-email': tr`Use the Google account with the same email as this account.`,
    '#google-taken': tr`That Google account is already connected to a different account.`,
    '#google-link-failed': tr`Connecting Google did not work. Try again.`,
  })[hash];

// Changes something about the account, says so, and draws the page with it
async function change(method, url, data, said) {
  await api(method, url, data);
  if (said) toast(said);
  const { user, teams } = await api('GET', '/me');
  Object.assign(state, { me: user, teams });
  await refresh();
}
const note = textContent => el('p', { className: 'soft', textContent });
const button = (id, textContent, onclick, className = 'main') => el('button', { className, id, textContent, onclick });
// A button that makes one change at once, without a dialog. It cannot be pressed twice.
const changeButton = (id, text, ...what) =>
  button(id, text, async e => {
    e.target.disabled = true;
    try {
      await change(...what);
    } catch (x) {
      toast(x.message);
      e.target.disabled = false;
    }
  });

function namePart() {
  const name = el('input', {
      type: 'text',
      id: 'pf-name',
      autocomplete: 'name',
      maxLength: 100,
      value: state.me.name,
    }),
    problem = el('p', { className: 'err', role: 'alert' });
  const form = el(
    'form',
    { className: 'pf-row' },
    field(tr`Full name`, name),
    button('pf-name-save', tr`Save name`),
    problem,
  );
  form.onsubmit = async e => {
    e.preventDefault();
    problem.textContent = '';
    try {
      await change('PUT', '/me/name', { name: name.value }, tr`Name saved.`);
    } catch (x) {
      problem.textContent = x.message;
    }
  };
  return [form, note(tr`Email: ${state.me.email}`)];
}

function passwordPart() {
  const has = state.me.hasPassword,
    title = has ? tr`Change password` : tr`Set a password`;
  const open = () =>
    dialog(
      title,
      [
        ...(has ? [['current', tr`Current password`, 'password']] : []),
        ['next', tr`New password (at least 10 characters)`, 'password'],
        ['again', tr`Repeat new password`, 'password'],
      ],
      async v => {
        if (v.next !== v.again) throw new Error(tr`The new passwords do not match.`);
        const said = has ? tr`Password changed. Your other devices were signed out.` : tr`Password set.`;
        await change('POST', '/password', v, said);
      },
    );
  return [
    note(
      has
        ? tr`Changing it signs you out on your other devices.`
        : tr`You signed up with Google, so this account has no password yet. With one, you can also sign in with your email.`,
    ),
    button('pw', title, open),
  ];
}

function googlePart() {
  if (!state.me.google)
    return [
      note(tr`Not connected. Use the Google account with the email ${state.me.email}.`),
      el('a', {
        className: 'button main',
        id: 'pf-google-on',
        href: '/auth/google/link',
        textContent: tr`Connect Google`,
      }),
    ];
  const off = changeButton(
    'pf-google-off',
    tr`Disconnect Google`,
    'DELETE',
    '/me/google',
    null,
    tr`Google is disconnected. Sign in with your email and password.`,
  );
  off.disabled = !state.me.hasPassword;
  return [
    note(tr`Connected. You can sign in with Google.`),
    state.me.hasPassword ? null : note(tr`Set a password above before you disconnect Google.`),
    off,
  ];
}

function remindersPart() {
  const { reminders: on, verified, email } = state.me;
  return [
    note(tr`An email the day before something is due.`),
    note(
      !on
        ? tr`Off.`
        : verified
          ? tr`On. Reminders go to ${email}.`
          : tr`On. Reminders start once you confirm ${email}.`,
    ),
    changeButton('remind', on ? tr`Turn off` : tr`Turn on`, 'PUT', '/me/reminders', { on: !on }),
  ];
}

// A private address that Google Calendar subscribes to. It lists what is still ahead.
function calendarPart() {
  const what = note(
    state.me.role === 'coach'
      ? tr`Your teams' due dates that not every speaker has done, and their planned tournaments.`
      : tr`Your due dates that you have not ticked off, and your planned tournaments.`,
  );
  if (!state.me.calendar)
    return [
      what,
      note(tr`Google Calendar updates it by itself, usually every few hours, so changes show up there later.`),
      changeButton(
        'pf-calendar',
        tr`Connect Google Calendar`,
        'POST',
        '/me/calendar',
        null,
        tr`Calendar link made. Now add it to Google Calendar.`,
      ),
    ];
  const url = `${location.origin}/cal/${state.me.calendar}.ics`,
    google = 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(url.replace(/^https?:/, 'webcal:'));
  return [
    what,
    newTab(google, tr`Add to Google Calendar`, { className: 'button main', id: 'pf-cal-add' }),
    linkBox('pf-cal-url', url, tr`Calendar link, for other calendar apps`),
    note(
      tr`Anyone with this link can see these events. Turning it off stops the link from working; remove the calendar in Google Calendar too.`,
    ),
    changeButton(
      'pf-cal-off',
      tr`Turn off the calendar link`,
      'DELETE',
      '/me/calendar',
      null,
      tr`The calendar link is turned off.`,
    ),
  ];
}

// The page of shared debates, materials and files. It gets its link when the person first shares something.
function libraryPart() {
  const key = state.me.library;
  if (!key)
    return [
      note(
        tr`Nothing shared yet. When you share a debate, material or reference file outside the team, it shows on your own page, and its link is here.`,
      ),
    ];
  const renew = () =>
    dialog(
      tr`Make a new link?`,
      [],
      () => change('POST', '/me/library', null, tr`The new link is ready. The old one no longer works.`),
      {
        text: tr`The old link stops working. Send the new one to the people who should still see your shared materials.`,
        button: tr`New link`,
      },
    );
  return [
    note(tr`Everything you share outside your teams is on this page. Send its link to whoever should see it.`),
    el('a', {
      className: 'button main',
      id: 'pf-lib-open',
      href: '#shared/library/' + key,
      textContent: tr`Open your page`,
    }),
    linkBox('pf-lib-url', sharedLink('library', key)),
    button('pf-lib-new', tr`New link`, renew, 'mini'),
  ];
}

const tutorialPart = () => [
  note(tr`Shows the main things you can do on this site, step by step.`),
  button('pf-tutorial', tr`Start the tutorial`, startTutorial),
];

// The explanation of the page finds the sections by their ids (tour/steps/account.js)
const section = (name, title, parts) => {
  const box = el('section', { className: 'pf', id: 'pf-in-' + name });
  fill(box, el('h2', { textContent: title }), ...parts);
  return box;
};
export function profileView() {
  const { role, library } = state.me,
    { google, mail } = state.config;
  $('view').replaceChildren(
    el(
      'main',
      { className: 'in panel profile' },
      el('h1', { textContent: tr`Your profile` }),
      section('name', tr`Name`, namePart()),
      section('password', tr`Password`, passwordPart()),
      google ? section('google', tr`Google account`, googlePart()) : null,
      mail && role === 'speaker' ? section('reminders', tr`Email reminders`, remindersPart()) : null,
      role === 'admin' ? null : section('calendar', tr`Google Calendar`, calendarPart()),
      role !== 'speaker' || library ? section('shared', tr`Shared materials`, libraryPart()) : null,
      role === 'admin' ? null : section('tutorial', tr`Tutorial`, tutorialPart()),
      section('delete', tr`Delete account`, deletePart()),
    ),
  );
}
