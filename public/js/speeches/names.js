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
export const shownTournament = name => (name === HOMEWORK ? tr(HOMEWORK) : name);
export const storedTournament = typed =>
  Lang.LIST.some(l => Lang.text(l, HOMEWORK) === typed.trim()) ? HOMEWORK : typed;
export const tournamentName = s => shownTournament(s.tournament) || tr`Practice / no tournament`;
