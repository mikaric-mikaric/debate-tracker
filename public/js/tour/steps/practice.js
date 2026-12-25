// The Motions, Timer, Calendar and Competition record tabs
import { $, phrase } from '../../core.js';
import { called } from '../box.js';
import { coaches, speaks } from '../who.js';

export const motions = {
  origin: {
    at: '.m-origin',
    when: speaks,
    title: phrase('Where the motions come from'),
    text: phrase(
      "Tournaments from Debate Directory, your coach's own motions, or the motions of your speeches. Choose one here.",
    ),
  },
  bank: {
    at: '.m-origin',
    when: coaches,
    title: phrase('Your own motions'),
    text: phrase(
      'At first you see motions from tournaments. Choose {0} to add your own, one by one or many at once. Your pupils see them too.',
    ),
    names: called('Team bank'),
  },
  add: {
    at: '.m-add',
    title: phrase('Add motions'),
    text: phrase('{0} adds one, with an info slide if it needs one. {1} adds a whole list, one motion per line.'),
    names: called('Add motion', 'Import'),
  },
  search: {
    at: 'label:has(> #m-q)',
    title: phrase('Search and filter'),
    text: phrase(
      'Type a word, or use the boxes beside it to see only some motions. The two buttons below pick from what is shown.',
    ),
  },
  pick: {
    at: '.m-picks',
    title: phrase('Practise with a motion'),
    text: phrase(
      '{0} picks one and shows it large, with a countdown of 15 or 30 minutes to prepare. {1} picks a type with weak results on Debate Directory; it needs a competition record.',
    ),
    names: called('Random motion', 'Tough motion'),
  },
  shown: {
    at: '#m-shown',
    title: phrase('Prepare it'),
    text: phrase('Choose the time and press {0}. The countdown goes on while you look at other tabs of this team.'),
    names: called('Start'),
  },
  tick: {
    at: ['#m-list li:has(.tick)', '#m-list'],
    when: speaks,
    title: phrase('Tick what you practised'),
    text: phrase(
      '{0} opens a motion with the countdown. Tick the box once you have practised it. You see only your own ticks; your coach sees how many practised it.',
    ),
    names: called('Prepare'),
  },
  practised: {
    at: ['#m-list li:has(.who-done)', '#m-list'],
    when: coaches,
    title: phrase('See who practised it'),
    text: phrase(
      'Each motion shows how many pupils practised it. Press that line to see who, or to tick it for someone.',
    ),
  },
};

export const timer = {
  clock: {
    at: '.tm-acts',
    title: phrase('Time a speech'),
    text: phrase('{0} starts and pauses the clock. The icons under it set it back to zero or go to another speech.'),
    names: called('Start'),
  },
  pois: {
    at: ['#tm-poi', '#tm-state'],
    when: () => !!$('tm-poi'),
    title: phrase('Points of information'),
    text: phrase('This says whether they are allowed now. While they are, press it to count 15 seconds for one.'),
  },
  list: {
    at: '.tm-list',
    title: phrase('The order of speeches'),
    text: phrase('Every speech in this format. Press one to go to it.'),
  },
  prep: {
    at: '.tm-prep',
    title: phrase('Prep time'),
    text: phrase('Each side has a clock of its own for preparing. Only one of them runs at a time.'),
  },
  settings: {
    at: '.tm-set',
    title: phrase('Format, clock and bells'),
    text: phrase('Choose the debate format, and whether the clock counts up or down. {0} turns the sound off.'),
    names: called('Mute bells'),
  },
  help: {
    at: '.tm-help',
    title: phrase('What the bells mean'),
    text: phrase('Under this line are the keys that work in place of the buttons.'),
  },
};

export const calendar = {
  months: {
    at: '#calendar .month',
    title: phrase('What happens when'),
    text: phrase(
      'Tournaments, practice speeches, due dates, finished work and new skill levels come here by themselves. Press a day to see all of it.',
    ),
  },
  move: {
    at: '.cal-nav',
    title: phrase('Other months'),
    text: phrase('The arrows go one month back or on. You can also choose a month and a year.'),
  },
  plan: {
    at: '#add-plan',
    title: phrase('Plan a tournament'),
    text: phrase('Press {0} for a tournament that is still ahead. You enter its name and its days.'),
    names: called('Add planned tournament'),
  },
  whose: {
    at: ['#calendar .whose', '#calendar .cal-side .tabs'],
    title: phrase('Whose events'),
    text: phrase("See everyone's events, or those of one speaker."),
  },
  legend: {
    at: ['#cal-legend', '.legend-h'],
    title: phrase('What the icons mean'),
    text: phrase('One icon fits on a day; +2 stands for two more kinds. Clear a box here to hide that kind.'),
  },
  day: {
    at: '#cal-day',
    title: phrase('The day you chose'),
    text: phrase('Everything on that day. A planned tournament can be changed or deleted here.'),
  },
};

export const record = {
  person: {
    at: '#record section',
    title: phrase('Competition record'),
    text: phrase(
      "Public results from Debate Directory, found by the name on the account. If they are someone else's or missing, the speaker chooses the right profile here.",
    ),
  },
  chart: {
    at: '#record figure',
    title: phrase('Results over time'),
    text: phrase('Point at a dot to see its tournament. On a keyboard, use the arrow keys.'),
  },
  motions: {
    at: '#record .bars',
    title: phrase('Strong and weak motion types'),
    text: phrase('To the right, better than expected in that type; to the left, worse. {0} on the {1} tab uses this.'),
    names: called('Tough motion', 'Motions'),
  },
};
