// The pages of people who are not signed in: the timer, which the site opens on, and turning a speech into text
//   #transcribe      uploading a recording, and the speeches uploaded in this browser
//   #transcribe-12   one of those speeches
//   #sign-in         signing in; also the address of a page that needs it, such as #team-5
import { $, el, state } from '../core.js';
import { needsSignIn } from '../account/return.js';
import { login } from '../account/signin.js';
import { timer } from '../timer/timer.js';
import { guestHeader } from './header.js';
import { ownSpeech } from './speech.js';
import { transcribe } from './transcribe.js';

export function guestPage() {
  state.seq++; // an answer for the page before comes too late
  if (needsSignIn()) return login();
  state.again = guestPage;
  guestHeader();
  const id = /^#transcribe(?:-(\d+))?$/.exec(location.hash);
  if (id) return id[1] ? ownSpeech(+id[1]) : transcribe();
  $('view').replaceChildren(el('main', { id: timer.part, className: 'in' }));
  timer.draw();
}
