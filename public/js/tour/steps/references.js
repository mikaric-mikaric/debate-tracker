// The References tab
import { phrase } from '../../core.js';
import { called } from '../box.js';
import { coaches, speaks } from '../who.js';

export const references = {
  give: {
    at: '#add-ref',
    when: coaches,
    title: phrase('Give them a file'),
    text: phrase(
      'A PDF, Markdown or text file of up to 20 MB. You choose when pupils see it: at once, from a date, or once they finish a debate or material.',
    ),
  },
  files: {
    at: ['#ref-list > li', '#refs .empty'],
    when: speaks,
    title: phrase('Files to learn from'),
    text: phrase(
      'Files from your coach and your teammates. Read or download them here. Some appear only on a date, or after you finish a debate or material.',
    ),
  },
  plan: {
    at: '#ref-list > li',
    when: coaches,
    title: phrase('Your files'),
    text: phrase('A file that not everyone sees yet says when it appears. Your pupils do not see that line.'),
  },
  own: {
    at: '#add-ref',
    when: speaks,
    title: phrase('Add a file of your own'),
    text: phrase(
      'A PDF, Markdown or text file of up to 20 MB. Everyone here and your coach see it at once, with your name.',
    ),
    optional: true,
  },
  open: {
    at: '#ref-view',
    title: phrase('The open file'),
    text: phrase('Read it here. Whoever may change the file can also edit its text here and press {0}.'),
    names: called('Save'),
  },
};
