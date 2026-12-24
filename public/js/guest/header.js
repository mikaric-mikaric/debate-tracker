// The top of the page for people who are not signed in: the logo, which leads to the timer, the language and theme
// switches, Upload speech and Sign in
import { $ } from '../core.js';
import { needsSignIn, signIn } from '../account/return.js';

export function guestHeader() {
  $('nav').hidden = false;
  $('nav').className = 'guest'; // the styles show the guest's part of the menu, and hide the rest
  $('notice').hidden = true;
  $('brand').href = '#timer';
  $('go-in').ariaCurrent = needsSignIn() ? 'page' : null;
  $('go-upload').ariaCurrent = location.hash.startsWith('#transcribe') ? 'page' : null;
}
// Only the logo, language and theme: on a card that comes before everything else, or where the reader may be signed in
export function bareHeader() {
  $('nav').hidden = false;
  $('nav').className = 'bare';
  $('notice').hidden = true;
  $('brand').removeAttribute('href');
}
$('go-in').onclick = e => {
  e.preventDefault();
  signIn();
};
