// The question mark on the privacy policy and the terms of service. Those pages do not load the rest of the page's code.
import { $ } from './core/dom.js';
import { phrase, tr } from './core/text.js';
import { explain } from './tour/box.js';

const STEPS = [
  {
    at: '.doc h1',
    title: phrase('The rules of this site'),
    text: phrase(
      'The privacy policy says what the site keeps about you and why. The terms say what you may expect, and what is expected of you.',
    ),
  },
  {
    at: '.tools',
    title: phrase('Language and colours'),
    text: phrase(
      'The letters switch between English and Serbian, in Latin or Cyrillic script. The moon or sun switches between light and dark colours.',
    ),
  },
  {
    at: '.home',
    title: phrase('Back to the app'),
    text: phrase('This takes you to where you can sign in, or to your team if you are signed in.'),
  },
];
const label = () => ($('help').ariaLabel = $('help').title = tr`Explain this page`);
label();
document.addEventListener('lang', label);
$('help').onclick = () => explain(STEPS, { leaveName: () => tr`Close` });
