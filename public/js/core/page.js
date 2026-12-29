// Drawing the page again after a change. main.js decides what is on the page and gives its functions here when it starts,
// so the other files can use them without importing main.js, which imports them.
import { toast } from './messages.js';

let main = null;
export const connectPage = functions => (main = functions);

// Asks who is signed in, then shows the right page: after signing in, or when the account changed
export const restart = () => main.restart();
// Loads what is on the page from the server and draws it
export const refresh = () => main.refresh();
// The same, with the list of teams in the menu
export const refreshTeams = () => main.refreshTeams();
// Draws the open team page from what is already loaded, after a choice that only changes how it looks
export const redraw = () => main.redraw();
// The reader went to another place in the team page: it gets its own address, and is drawn
export const visit = () => main.visit();

// Changes something on the server, then shows the result. A problem is shown as a message.
export async function act(change, after) {
  try {
    await change();
    await refresh();
    after?.();
  } catch (e) {
    toast(e.message);
  }
}
