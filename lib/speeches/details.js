'use strict';
// What people fill in about a speech: tournament, round, position, result, points and motion. All of it is optional.
const { bad } = require('../errors');
const { anyDate, FIELD } = require('../checks');
const { ROUNDS, POSITIONS, isOutround, resultsFor, POINTS } = require('../../public/rules.js');

const pick = (v, list, message) => {
  v = v ?? '';
  if (v !== '' && !list.includes(v)) throw bad(message);
  return v;
};
// The values in the order of COLUMNS
const COLUMNS = ['tournament', 'tournament_date', 'round', 'position', 'result', 'points', 'motion'];
function speechDetails(b) {
  const round = pick(b.round, ROUNDS, 'Choose a round from the list.');
  if (b.result && !round) throw bad('Choose the round before the result.');
  const p = b.points ?? '';
  if (p !== '' && !(Number.isInteger(Number(p)) && Number(p) >= POINTS.min && Number(p) <= POINTS.max))
    throw bad('Speaker points must be a whole number from 50 to 100.');
  return [
    FIELD.tournament.optional(b.tournament),
    b.tdate ? anyDate(b.tdate) : '',
    round,
    pick(b.position, POSITIONS, 'Choose a position from the list.'),
    pick(b.result, resultsFor(round), 'Choose a result from the list.'),
    p === '' || isOutround(round) ? null : Number(p),
    FIELD.motion.optional(b.motion),
  ];
}

// The points to show. Speeches from before version 1.39.1 can have some for an outround; they stay in the database, unseen.
const pointsOf = s => (isOutround(s.round) ? null : s.points);

module.exports = { COLUMNS, pointsOf, speechDetails };
