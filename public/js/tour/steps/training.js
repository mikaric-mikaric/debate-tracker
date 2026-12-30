// The Training tab
import { $, isGroup, phrase } from '../../core.js';
import { called } from '../box.js';
import { coaches, isAdmin, speaks } from '../who.js';

export const training = {
  due: {
    at: '#due',
    title: phrase('What is due next'),
    text: phrase('Homework, debates and materials with the nearest due dates. Late ones are marked.'),
  },
  homework: {
    at: ['#list-homework li:has(.tick)', '#list-homework'],
    when: speaks,
    title: phrase('Speech homework'),
    text: phrase(
      'Your coach asks for a speech on a motion here. Upload one with the same motion, and it is ticked for you.',
    ),
  },
  addHomework: {
    at: '#add-homework',
    title: phrase('Ask for a speech'),
    text: phrase('Press {0}, type the motion and choose who gives a speech on it. A speech on that motion ticks it.'),
    names: called('Add homework'),
  },
  watch: {
    at: ['#list-debates li:has(.tick)', '#list-debates'],
    when: speaks,
    title: phrase('Watch debates and tick them'),
    text: phrase('Your coach puts debates here. Watch one, then tick its box. Your coach sees what you have done.'),
  },
  unfold: {
    at: '#fold-debates',
    title: phrase('Only what is left'),
    text: phrase(
      'This list shows what you have not done yet. The button beside its name unfolds all of it, and folds it again.',
    ),
  },
  addDebate: {
    at: '#add-debates',
    title: phrase('Give them a debate to watch'),
    text: phrase(
      'Press {0}, then paste a YouTube link and type the motion. With a due date, it also shows in the {1}. You can add it to several teams at once.',
    ),
    names: called('Add debate', 'Calendar'),
  },
  doneBy: {
    at: ['#list-debates li:has(.who-done)', '#list-debates'],
    when: coaches,
    title: phrase('See who has done it'),
    text: phrase(
      'Each debate and material shows how many have finished it. Press that line to see who, or to tick it for someone.',
    ),
  },
  progress: {
    at: '#prog-debates',
    title: phrase('Progress'),
    text: phrase('How much of the list is finished. The bar grows with every tick.'),
  },
  filter: {
    at: '#tabs-debates',
    title: phrase('Show only a part'),
    text: phrase('Choose whether to see everything, only what is left, or only what is finished.'),
  },
  learn: {
    at: ['#list-materials li:has(.tick)', '#list-materials'],
    when: speaks,
    title: phrase('Learning materials'),
    text: phrase('Links and files from your coach. Open one, and tick it when you have finished it.'),
  },
  addMaterial: {
    at: '#add-materials',
    title: phrase('Give them something to learn from'),
    text: phrase(
      'Press {0} and paste a link, or type the name of a file from the {1} tab. The rest works as with debates.',
    ),
    names: called('Add material', 'References'),
  },
  rate: {
    at: '#bench',
    when: () => speaks() && !isGroup(),
    title: phrase('Rate your skills'),
    text: phrase(
      'Press a block to set your level, from 1 to 10. Pressing the same block again clears it. The small icon beside your name opens a note for what to work on.',
    ),
  },
  skills: {
    at: '#bench',
    when: () => coaches() && !isGroup(),
    title: phrase('Skills'),
    text: phrase(
      'You choose the skills with {0}. The speakers rate themselves from 1 to 10 and write notes, and you see both here.',
    ),
    names: called('Add skill'),
  },
  adminLevels: {
    at: '#skills .seg',
    when: () => isAdmin() && !!$('skills'),
    title: phrase('Levels, for admins'),
    text: phrase('As an admin you can also set the levels and notes of every speaker. A coach cannot.'),
  },
};
