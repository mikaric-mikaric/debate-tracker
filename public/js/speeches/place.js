// Where the Speeches tab is: at the list of tournaments, in one tournament, or at one speech. Also the full speeches
// (transcript, notes, comments) that were opened, because the list has only their details.
import { $, api, redraw, refresh, state, toast } from '../core.js';
import { drawHeader } from '../header.js';

export const place = { tournament: null, speech: null }; // a group's key, a speech's number, or neither
const opened = new Map();
export const fullSpeech = id => opened.get(id);

const go = where => Object.assign(place, { tournament: null, speech: null }, where);
export const toTournaments = () => go({});
export const toTournament = key => go({ tournament: key });
// Another team was opened
export function startAgain() {
  toTournaments();
  opened.clear();
}
export function forgetSpeech(id, tournament) {
  opened.delete(id);
  toTournament(tournament);
}

const fetchSpeech = async id => opened.set(id, await api('GET', '/speeches/' + id));
export async function openSpeech(s) {
  try {
    if (s.status === 'done') await fetchSpeech(s.id);
  } catch (e) {
    return toast(e.message);
  }
  go({ speech: s.id });
  markSeen(s);
  redraw();
  scrollTo(0, $('speeches').offsetTop - 20);
  $('back-talk')?.focus();
}
// After a change to a speech
export async function reopen(id) {
  if (opened.has(id)) await fetchSpeech(id);
  await refresh();
}
// When the list comes from the server: loads an open speech again if someone else changed it (rev counts its comments,
// words change with a corrected transcript), or if it was opened while it was being transcribed and is now ready
export const followChanges = list =>
  Promise.all(
    list
      .filter(s => {
        const full = opened.get(s.id);
        return full ? full.rev !== s.rev || full.words !== s.words : place.speech === s.id && s.status === 'done';
      })
      .map(async s => {
        await fetchSpeech(s.id);
        if (place.speech === s.id) markSeen(s); // new feedback that arrives while it is open is seen
      }),
  );
// The reader has seen this speech: takes the "new" mark off it, and counts the teams' new speeches again
async function markSeen(s) {
  if (!s.fresh) return;
  s.fresh = false;
  try {
    await api('PUT', `/speeches/${s.id}/seen`);
    const { teams } = await api('GET', '/me');
    state.teams = teams;
    if (state.cur) {
      drawHeader();
      redraw();
    }
  } catch (e) {
    toast(e.message);
  }
}
// What was open may be gone: deleted, or its speaker left the team
export function checkPlace(list, inGroup) {
  if (place.speech && !list.some(s => s.id === place.speech)) toTournaments();
  if (place.tournament && !list.some(s => inGroup(s, place.tournament))) toTournaments();
}
