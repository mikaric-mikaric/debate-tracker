// What the page is showing. Every part of the page reads it here. What only one tab needs is kept in that tab's folder.
export const state = {
  config: null, // the site's settings (GET /api/config)
  me: null, // who is signed in, or null
  teams: [], // the reader's teams, for the menu
  cur: null, // the team that is open, with what its tabs have loaded; null on other pages
  tab: 'upload', // most people open the app to add a speech
  seq: 0, // counts the pages asked for, so that a slow answer never replaces a newer page
  again: null, // draws the sign-in or shared page again, in another language
};
// Signed out, or the account is gone
export function forgetReader() {
  Object.assign(state, { me: null, cur: null, teams: [], tab: 'upload' });
}
