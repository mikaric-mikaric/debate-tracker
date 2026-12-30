// The Upload speech and Speeches tabs
import { phrase, state } from '../../core.js';
import { called } from '../box.js';
import { coaches, speaks } from '../who.js';

const off = () => state.cur?.talks?.ready === false, // the site cannot turn speech into text
  on = () => !off();

export const upload = {
  off: {
    at: '#up-note',
    when: off,
    title: phrase('Uploading is off'),
    text: phrase('This site cannot turn recordings into text yet. You can still save a speech without one.'),
  },
  file: {
    at: 'label:has(> #up-file)',
    when: on,
    title: phrase('Choose the recording'),
    text: phrase(
      'One speech, as audio or video, up to 200 MB. The site turns it into text and then deletes the recording. Without one, the speech is saved with its details only.',
    ),
  },
  who: {
    at: 'label:has(> #up-user)',
    when: () => on() && coaches() && state.cur.speakers.length > 1,
    title: phrase('Whose speech it is'),
    text: phrase('You can upload a speech for a pupil. Choose who gave it, and it goes on their list.'),
    optional: true,
  },
  language: {
    at: 'label:has(> #up-lang)',
    when: on,
    title: phrase('Language spoken'),
    text: phrase('The site finds out the language by itself. Choose it here if it gets it wrong.'),
    optional: true,
  },
  details: {
    at: '#up-details',
    when: on,
    title: phrase('Tournament, round and motion'),
    text: phrase(
      'Fill in what you know, or add it later. With these details, speeches are sorted by tournament and show in the {0}.',
    ),
    names: called('Calendar'),
    optional: true,
  },
  self: {
    at: '#up-self-l',
    when: on,
    title: phrase('Self-study notes'),
    text: phrase('What went well and what to work on. Whoever can read the speech in the team can read this too.'),
    optional: true,
  },
  coach: {
    at: '#up-coach-l',
    when: on,
    title: phrase('Coach feedback'),
    text: phrase('Write feedback now, or later on the speech itself. The speaker sees it there.'),
    optional: true,
  },
  send: {
    at: '#up-send',
    when: on,
    title: phrase('Send it'),
    text: phrase('Press {0}. The text is usually ready within a few minutes, on the {1} tab.'),
    names: called('Upload', 'Speeches'),
  },
};

export const speeches = {
  newest: {
    at: '#speeches .recent',
    title: phrase('Newest speeches'),
    text: phrase('The last three that were uploaded. Press one to open it.'),
  },
  list: {
    at: ['#speeches .tours', '#speeches .empty'],
    title: phrase('Speeches by tournament'),
    text: phrase(
      'Uploaded speeches are listed here. Press a tournament to see its rounds, then a round to open the speech.',
    ),
  },
  rounds: {
    at: '#speeches .rounds',
    title: phrase('The rounds of this tournament'),
    text: phrase('Each row is one speech, with its position and result. Press it to open the speech.'),
  },
  download: {
    at: '#talk-download',
    title: phrase('Download the speeches'),
    text: phrase(
      'As .md or .txt files: all in one, or a zip with a file for each tournament. You choose whether coach comments go in.',
    ),
    optional: true,
  },
  // An open speech
  share: {
    at: '#speeches .share-line',
    title: phrase('Who can read this speech'),
    text: phrase(
      'With {0}, the speaker makes a link for people outside the team, and chooses whether they can comment. Notes and feedback are never shared.',
    ),
    names: called('Share'),
    optional: true,
  },
  acts: {
    at: '#speeches .talk-head .acts',
    title: phrase('Details and text'),
    text: phrase(
      'Change the tournament details, or copy the text. Only the speaker and admins can correct the text or delete the speech.',
    ),
  },
  self: {
    at: '#box-self',
    title: phrase('Self-study notes'),
    text: phrase('What the speaker wants to remember and work on. The speaker writes it, and the coach can read it.'),
  },
  coach: {
    at: '#box-coach',
    title: phrase('Coach feedback'),
    text: phrase('What the coach says about the speech as a whole. The speaker reads it here.'),
  },
  comment: {
    at: '#speeches .para',
    title: phrase('The text, with comments'),
    text: phrase(
      'A computer wrote down the speech, so expect mistakes, above all in names. Press {0} at a paragraph to say something about that part.',
    ),
    names: called('Comment'),
  },
  whole: {
    at: '#speeches .whole:not(.visitors)',
    title: phrase('Feedback on the whole speech'),
    text: phrase(
      'Comments that are not about a single paragraph. Everyone who can read the speech in the team can add one.',
    ),
  },
  visitors: {
    at: '#speeches .visitors',
    title: phrase('Comments from visitors'),
    text: phrase('What people outside the team wrote on the shared speech. The speaker and the coach can delete it.'),
  },
};

// For the tutorial, where there may be no speech to open yet
export const inSpeech = {
  read: {
    at: '#view-speeches',
    when: speaks,
    title: phrase('Read your feedback'),
    text: phrase(
      'Open a speech to read its text and what your coach says about it. You can write self-study notes, correct the text, and comment on any paragraph.',
    ),
  },
  give: {
    at: '#view-speeches',
    when: coaches,
    title: phrase('Give feedback'),
    text: phrase(
      'Open a speech to read its text. Press {0} for the speech as a whole, or {1} at a paragraph for one part of it.',
    ),
    names: called('Write feedback', 'Comment'),
  },
  share: {
    at: '#view-speeches',
    when: speaks,
    title: phrase('Show a speech to others'),
    text: phrase(
      'Your speeches are closed to people outside the team. With {0} on an open speech, you make a link for them.',
    ),
    names: called('Share'),
    optional: true,
  },
};
