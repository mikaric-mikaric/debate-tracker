// What every part of the page uses, from one place. Each file in core/ does one thing. They do not import anything
// from outside core/, so they are ready before the others run.
export * from './core/state.js'; // what the page is showing
export * from './core/text.js'; // texts in the chosen language, numbers and dates
export * from './core/dom.js'; // making parts of the page
export * from './core/kept.js'; // settings kept in this browser
export * from './core/api.js'; // talking to the server
export * from './core/page.js'; // drawing the page again after a change
export * from './core/messages.js'; // short messages at the bottom of the page
export * from './core/dialog.js'; // the dialog, and the Edit and Delete buttons that open it
export * from './core/people.js'; // people on a team page, as the reader calls them
export * from './core/teams.js'; // adding the same thing to several teams
