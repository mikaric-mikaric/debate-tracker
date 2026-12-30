// The header of every page, the page of people who are in no team yet, and the row of tabs. Steps are described in ../box.js.
import { $, phrase, state } from '../../core.js';
import { called } from '../box.js';
import { isAdmin, isGuest } from '../who.js';

export const noTeam = {
  email: {
    at: '#no-team .empty',
    when: () => state.me?.role !== 'coach',
    title: phrase('Give your coach this email'),
    text: phrase(
      'Only a coach can add you to a team. Send them the address you see here. Once they add you, your team shows up here by itself.',
    ),
  },
  create: {
    at: '#first-team',
    title: phrase('Create your first team'),
    text: phrase(
      'Your pupils need speaker accounts first. Then press {0} and enter their emails, one per line. A team has 1 to 5 speakers and skills. A group is a class of 5 to 30 students, without skills.',
    ),
    names: called('Create team or group'),
  },
};

export const teamHeader = {
  edit: {
    at: '#edit-team',
    title: phrase('Change the team'),
    text: phrase(
      'Change its name or its people here. A speaker you replace keeps their account and speeches, but no longer sees this team.',
    ),
  },
  tabs: {
    at: '#views',
    title: phrase('The tabs'),
    text: phrase(
      'Each tab has its own part of the training. When they do not all fit, the arrows at the ends show the rest. The question mark at the bottom explains the tab that is open.',
    ),
  },
};

export const header = {
  notice: {
    at: '#notice .in',
    when: () => !$('notice').hidden,
    title: phrase('Confirm your email'),
    text: phrase('Open the link in the email we sent you. If it did not arrive, look in the spam folder or press {0}.'),
    names: called('Send the link again'),
  },
  teams: {
    at: '#pick',
    when: () => state.teams.length > 1,
    title: phrase('Your teams'),
    text: phrase('Open another team or group here. Progress is kept separately in each one.'),
  },
  panel: {
    at: '#panel',
    when: () => isAdmin() && location.hash !== '#admin',
    title: phrase('Control panel'),
    text: phrase('Accounts, all teams, default skills, the order of the tabs, guest speeches and the backup.'),
  },
  me: {
    at: '#me',
    when: () => !!state.me && location.hash !== '#profile',
    title: phrase('Your profile'),
    text: phrase('Press your name to change your name or password.'),
  },
  tools: {
    at: '.tools',
    title: phrase('Language and colours'),
    text: phrase(
      'The letters switch between English and Serbian, in Latin or Cyrillic script. The moon or sun switches between light and dark colours.',
    ),
  },
  upload: {
    at: '#go-upload',
    when: () => isGuest() && !location.hash.startsWith('#transcribe'),
    title: phrase('Get a speech as text'),
    text: phrase('Upload a recording and read what was said. You do not need an account for it.'),
  },
  signIn: {
    at: '#go-in',
    when: () => isGuest() && !$('login'),
    title: phrase('Sign in or create an account'),
    text: phrase(
      'With an account you train in a team: debates to watch, skills, motions, a calendar, and feedback on your speeches.',
    ),
  },
};
