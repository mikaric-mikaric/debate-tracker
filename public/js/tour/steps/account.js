// The profile page, and the control panel for admins
import { phrase } from '../../core.js';
import { called } from '../box.js';

export const profile = {
  name: {
    at: '#pf-in-name',
    title: phrase('Name'),
    text: phrase('Your teams see this name. Competition records are found by it too, so write it as tournaments do.'),
  },
  password: {
    at: '#pf-in-password',
    title: phrase('Password'),
    text: phrase('At least 10 characters. A new one signs you out on your other devices.'),
  },
  google: {
    at: '#pf-in-google',
    title: phrase('Google account'),
    text: phrase('Connect it to sign in without typing a password. It must have the same email as this account.'),
  },
  reminders: {
    at: '#pf-in-reminders',
    title: phrase('Email reminders'),
    text: phrase('You get an email the day before a debate or material is due. Turn that off or on here.'),
  },
  calendar: {
    at: '#pf-in-calendar',
    title: phrase('Google Calendar'),
    text: phrase(
      'Puts due dates and planned tournaments into your own calendar app. Keep the link to yourself: whoever has it can see them.',
    ),
  },
  shared: {
    at: '#pf-in-shared',
    title: phrase('Shared materials'),
    text: phrase('What you share outside your teams is on one page. Its link is here once you have shared something.'),
  },
  tutorial: {
    at: '#pf-in-tutorial',
    title: phrase('Tutorial'),
    text: phrase('Goes through the main things again, from the beginning.'),
  },
  remove: {
    at: '#pf-in-delete',
    title: phrase('Delete account'),
    text: phrase('Deletes your account and your data for good. The page asks you to confirm it first.'),
  },
};

export const panel = {
  teams: {
    at: '#ad-teams',
    title: phrase('Teams'),
    text: phrase(
      'Every team and group on the site. Press a name to open it. {0} gives it another coach or other speakers.',
    ),
    names: called('Edit'),
  },
  skills: {
    at: '#ad-skills',
    title: phrase('Default skills'),
    text: phrase('Every new team starts with a copy of this list. Changes here do not reach teams that already exist.'),
  },
  tabs: {
    at: '#ad-tabs',
    title: phrase('Tab order'),
    text: phrase('The arrows change the order of the tabs on every team page, for everyone.'),
  },
  sections: {
    at: '#ad-sections',
    title: phrase('Training tab order'),
    text: phrase(
      'The arrows change the order of the sections on the Training tab. Save order asks which teams get it.',
    ),
  },
  people: {
    at: '#ad-people',
    title: phrase('People'),
    text: phrase(
      'Add people, change their role or give them a new password. A temporary password is shown only once, so pass it on right away.',
    ),
  },
  guests: {
    at: '#ad-guests',
    title: phrase('Guest speeches'),
    text: phrase(
      'Speeches that people uploaded without an account. You can read them, and delete old ones to free space.',
    ),
  },
  backup: {
    at: '#ad-backup',
    title: phrase('Backup'),
    text: phrase('Downloads the whole site in one file. It holds the data of everyone here, so keep it private.'),
  },
};
