// The question mark in the header: explains the page that is open. Every step of every page is in one list, and those
// whose part is on the page now are shown. So a new part of a page needs only a step in the right file in steps/.
import { $, phrase, state, tr } from '../core.js';
import { explain, isOnPage } from './box.js';
import { panel, profile } from './steps/account.js';
import { cards, guest, shared } from './steps/guest.js';
import { header, noTeam, teamHeader } from './steps/header.js';
import { calendar, motions, record, timer } from './steps/practice.js';
import { references } from './steps/references.js';
import { speeches, upload } from './steps/speeches.js';
import { training } from './steps/training.js';
import { hasTutorial, startTutorial } from './tutorial.js';

// In the order they are shown: what is on the page, then what is around it
const EVERY = [
  noTeam,
  upload,
  timer,
  training,
  speeches,
  record,
  calendar,
  motions,
  references,
  profile,
  panel,
  cards,
  guest,
  shared,
  teamHeader,
  header,
].flatMap(steps => Object.values(steps));

// While a page is still loading, or could not be shown
const NOTHING = {
  at: '#view',
  title: phrase('Nothing to explain yet'),
  text: phrase('The page is still loading, or it could not be shown. Try again in a moment.'),
};

function explainPage() {
  const steps = EVERY.filter(isOnPage),
    aboutPage = steps.some(step => !Object.values(header).includes(step));
  explain(aboutPage ? steps : [NOTHING], {
    leaveName: () => tr`Close`,
    more: state.me && hasTutorial() ? { name: () => tr`Start the tutorial`, run: startTutorial } : null,
  });
}
export function labelHelp() {
  $('help').ariaLabel = $('help').title = tr`Explain this page`;
}
$('help').onclick = explainPage;
document.addEventListener('lang', labelHelp);
