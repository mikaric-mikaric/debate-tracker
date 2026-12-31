// How rounds, results and points are written. Round, position and outround names are the same in every language.
// ROUNDS, POSITIONS and resultsFor are shared with the server, in public/rules.js.
import { phrase, tr } from '../core.js';

export const PLACES = {
  1: phrase('1st place'),
  2: phrase('2nd place'),
  3: phrase('3rd place'),
  4: phrase('4th place'),
  advanced: phrase('Advanced'),
  eliminated: phrase('Eliminated'),
};
export const roundName = round => (/^[1-9]$/.test(round) ? tr`Round ${round}` : round || tr`No round`);
export const pointsText = points => tr('{0} points', points);

// Speech homework has one tournament for everyone: kept under this name, and shown in the reader's language
export const HOMEWORK = phrase('Homework speeches');
// Typed in any of the languages, with or without capitals, it is that one tournament
const lower = text => text.trim().toLocaleLowerCase();
export const isHomework = name => !!name && Lang.LIST.some(l => lower(Lang.text(l, HOMEWORK)) === lower(name));
export const storedTournament = typed => (isHomework(typed) ? HOMEWORK : typed);
export const shownTournament = name => (isHomework(name) ? tr(HOMEWORK) : name);
export const tournamentName = s => shownTournament(s.tournament) || tr`Practice / no tournament`;
