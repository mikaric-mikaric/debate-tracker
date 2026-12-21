'use strict';
// Rules that the page and the server both use, so they are written only once. The page loads this as a script
// (it sets Rules); the server loads it with require. Round, position and outround names are the same in every language.
const Rules = (() => {
  // Rounds 1 to 9 are placed 1st to 4th; any other round is an outround, where a team advances or is eliminated
  // prettier-ignore
  const ROUNDS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'OF', 'QF', 'SF', 'GF', 'ESLQF', 'ESLSF', 'ESLF', 'EFLSF', 'EFLF', 'NSF', 'NF'];
  const POSITIONS = ['PM', 'DPM', 'LO', 'DLO', 'GM', 'GW', 'OM', 'OW'];
  const resultsFor = round => (!round ? [] : /^[1-9]$/.test(round) ? ['1', '2', '3', '4'] : ['advanced', 'eliminated']);
  // Languages people can choose for a recording. Without one, the speech model detects it.
  // prettier-ignore
  const LANGUAGES = ['en', 'hr', 'bs', 'sr', 'sl', 'mk', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'cs', 'sk', 'hu', 'ro', 'bg', 'el', 'tr', 'ru', 'uk', 'ar', 'he', 'hi', 'id', 'ja', 'ko', 'zh'];
  const POINTS = { min: 50, max: 100 }; // speaker points
  const LEVEL = { min: 1, max: 10 }; // skill levels
  const MAX_UPLOAD_MB = 200; // the largest recording
  return { ROUNDS, POSITIONS, resultsFor, LANGUAGES, POINTS, LEVEL, MAX_UPLOAD_MB };
})();
if (typeof module !== 'undefined') module.exports = Rules;
