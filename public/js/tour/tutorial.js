// The tutorial for speakers and coaches. The first part opens by itself on a new account: the header, and how to get a
// team. The second part follows on the first team that they open, so it shows their own page. Skipping ends it for good;
// closing the page does not. They can start it again on their profile or from the question mark.
import { $, api, dialogOpen, phrase, refresh, state, toast, tr, visit } from '../core.js';
import { called, explain, isExplaining } from './box.js';
import { header, noTeam, teamHeader } from './steps/header.js';
import { calendar, motions, record, timer } from './steps/practice.js';
import { references } from './steps/references.js';
import { inSpeech, speeches, upload } from './steps/speeches.js';
import { training } from './steps/training.js';

const FIRST_PART = 1, // as the server keeps it, see step 14 in lib/db/upgrades.js
  ALL = 2;

/* ---------- what is in it ---------- */
const welcome = {
  at: '#brand',
  title: phrase('Welcome to Debate tracker'),
  text: phrase(
    'This tutorial shows the main things you can do here, in small steps. {0} ends it, and you can start it again later.',
  ),
  names: called('Skip tutorial'),
};
const toBeContinued = {
  at: '#help',
  title: phrase('More once you have a team'),
  text: phrase(
    'The tutorial goes on when you open your first team. Until then, the question mark explains the page you are on.',
  ),
};
const theEnd = {
  at: '#help',
  title: phrase('Help on every page'),
  text: phrase(
    'That is all. Press the question mark whenever you want the open page explained, or this tutorial again.',
  ),
};
const profile = {
  speaker: {
    ...header.me,
    text: phrase(
      'Press your name to change your name or password. You can also put your due dates and tournaments into Google Calendar there.',
    ),
  },
  coach: {
    ...header.me,
    text: phrase(
      "Press your name to change your name or password. You can also put your teams' due dates into Google Calendar there.",
    ),
  },
};
const moreTeams = {
  at: '#new-team',
  title: phrase('More teams'),
  text: phrase('You can have as many teams and groups as you like. {0} makes another one.'),
  names: called('Create team or group'),
};
const share = {
  at: '#me',
  title: phrase('Share your materials'),
  text: phrase(
    'When you add a debate, material or file, you can also share it outside the team. The link to your page of shared materials is on your profile.',
  ),
};

// Opens the tab first, as if its button was pressed
const on = (tab, ...steps) =>
  steps.map(step => ({ ...step, before: () => state.tab !== tab && $('view-' + tab)?.click() }));
const optional = steps => steps.map(step => ({ ...step, optional: true }));
const hasRecord = () => !!state.cur?.records; // the site can turn Debate Directory off

const START = { speaker: [profile.speaker, header.notice], coach: [profile.coach, header.notice] };
const NO_TEAM = { speaker: [noTeam.email, toBeContinued], coach: [noTeam.create, toBeContinued] };
const TEAM = {
  speaker: [
    ...on('upload', header.teams, teamHeader.tabs, upload.off, upload.file, upload.details, upload.send),
    ...on('speeches', speeches.list, inSpeech.read),
    ...on('training', training.homework, training.watch, training.learn, training.rate),
    ...on('motions', motions.origin, motions.pick, motions.tick),
    ...on('references', references.files),
    ...on('calendar', calendar.months),
    ...optional([
      ...on('calendar', calendar.plan),
      ...on('timer', timer.clock, timer.settings),
      ...on('references', references.own),
      ...on('speeches', inSpeech.share),
      ...on('record', { ...record.person, when: hasRecord }),
      ...on('upload', header.tools),
    ]),
    ...on('upload', theEnd),
  ],
  coach: [
    ...on('training', teamHeader.edit, teamHeader.tabs),
    ...on('training', training.addHomework, training.addDebate, training.addMaterial, training.doneBy, training.skills),
    ...on('speeches', speeches.list, inSpeech.give),
    ...on('references', references.give),
    ...on('motions', motions.bank),
    ...on('calendar', calendar.months),
    ...optional([
      ...on('motions', motions.pick),
      ...on('calendar', calendar.plan),
      ...on('upload', upload.off, upload.who),
      ...on('timer', timer.clock, timer.settings),
      ...on('record', { ...record.person, when: hasRecord }),
      ...on('upload', share, moreTeams, header.tools),
    ]),
    ...on('upload', theEnd),
  ],
};

/* ---------- when it opens ---------- */
export const hasTutorial = () => !state.me.mustChange && ['speaker', 'coach'].includes(state.me.role);
let asked = false, // someone pressed Start the tutorial
  askedFor = null; // the team whose Upload speech tab was opened for the tutorial, so that a failure is not tried over and over
const seenHere = new Map(); // person → how much, in case the server could not be told, or answers with what it was before

const seen = () => Math.max(state.me.tutorial, seenHere.get(state.me.id) || 0);
function remember(much) {
  seenHere.set(state.me.id, much);
  api('PUT', '/me/tutorial', { seen: much }).catch(() => {}); // then it opens again next time
}

// Called by main.js each time a page was loaded. Nothing happens while a dialog is open; closing it asks again.
export function tutorialIfNew() {
  if (!state.me || !hasTutorial() || dialogOpen() || isExplaining()) return;
  const inTeam = !!(state.cur && $('views'));
  if (!inTeam && !$('no-team')) return; // such as on the profile
  if (!asked && (seen() === ALL || (seen() === FIRST_PART && !inTeam))) return;
  // The steps depend on whether uploading is on, which comes with the Upload speech tab
  if (inTeam && !state.cur.talks) {
    if (askedFor === state.cur.id) return; // it could not be loaded. The tutorial opens once it is there.
    askedFor = state.cur.id;
    state.tab = 'upload';
    visit();
    return refresh();
  }
  const { role } = state.me,
    beginning = asked || seen() < FIRST_PART ? [welcome, ...START[role]] : [];
  asked = false;
  const steps = [...beginning, ...(inTeam ? TEAM : NO_TEAM)[role]];
  explain(
    steps.filter(step => !step.when || step.when()),
    {
      leaveName: () => tr`Skip tutorial`,
      onLeave: () => {
        remember(ALL);
        toast(tr`You can start the tutorial again with the question mark, or on your profile.`);
      },
      onEnd: () => remember(inTeam ? ALL : FIRST_PART),
    },
  );
}
// From the profile or the question mark: goes to a team, or to the page of people without one, and starts there
export function startTutorial() {
  asked = true;
  askedFor = null;
  state.tab = 'upload';
  if (state.cur && $('views')) visit();
  if ($('no-team') || (state.cur && $('views'))) return refresh();
  location.hash = state.teams.length ? 'team-' + state.teams[0].id : '';
}
$('dlg').addEventListener('close', () => setTimeout(tutorialIfNew));
