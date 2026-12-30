'use strict';
// Rules that the page and the server both use, so they are written only once. The page loads this as a script
// (it sets Rules); the server loads it with require. Round, position and outround names are the same in every language.
const Rules = (() => {
  // Rounds 1 to 9 are placed 1st to 4th; any other round is an outround, where a team advances or is eliminated
  // prettier-ignore
  const ROUNDS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'OF', 'QF', 'SF', 'GF', 'ESLQF', 'ESLSF', 'ESLF', 'EFLSF', 'EFLF', 'NSF', 'NF'];
  const POSITIONS = ['PM', 'DPM', 'LO', 'DLO', 'GM', 'GW', 'OM', 'OW'];
  const isOutround = round => !!round && !/^[1-9]$/.test(round); // nobody gets speaker points in one
  const resultsFor = round => (!round ? [] : isOutround(round) ? ['advanced', 'eliminated'] : ['1', '2', '3', '4']);
  // Languages people can choose for a recording. Without one, the speech model detects it.
  // prettier-ignore
  const LANGUAGES = ['en', 'hr', 'bs', 'sr', 'sl', 'mk', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'cs', 'sk', 'hu', 'ro', 'bg', 'el', 'tr', 'ru', 'uk', 'ar', 'he', 'hi', 'id', 'ja', 'ko', 'zh'];
  const POINTS = { min: 50, max: 100 }; // speaker points
  const LEVEL = { min: 1, max: 10 }; // skill levels
  const MAX_UPLOAD_MB = 200; // the largest recording
  // How many pupils: a team from 1 (Lincoln-Douglas) to 5 (World Schools), a group of students from 5 to 30
  const SIZE = { team: { min: 1, max: 5 }, group: { min: 5, max: 30 } };
  // Reference files: what kinds, and the largest
  const REF_TYPES = { pdf: 'application/pdf', md: 'text/markdown', txt: 'text/plain' };
  const MAX_REF_MB = 20;
  // Sharing outside the team: not shared, anyone with the link, or only people signed in to this site
  const SHARE = ['', 'public', 'users'];
  // The tabs of a team page that the admin can put in order. Upload speech and Timer are always first, so they are not in the list.
  const TABS = ['training', 'speeches', 'record', 'calendar', 'motions', 'references'];
  // The sections of the Training tab, which the admin can put in order
  const SECTIONS = ['due', 'homework', 'debates', 'materials', 'skills'];
  // The motion bank. Categories and levels are short codes, and the page translates their names. Formats are the same in
  // every language; 'any' is a motion for any format. A team or group holds at most max motions, and one import adds at most import.
  // prettier-ignore
  const MOTION = {
    categories: ['economics', 'politics', 'ir', 'philosophy', 'ethics', 'social', 'science', 'education', 'gender', 'religion', 'environment', 'culture', 'law', 'sport', 'other'],
    levels: ['novice', 'intermediate', 'open'],
    formats: ['any', 'BP', 'WSDC', 'AP', 'LD', 'PF'],
    max: 2000,
    import: 500,
  };
  // prettier-ignore
  return { ROUNDS, POSITIONS, isOutround, resultsFor, LANGUAGES, POINTS, LEVEL, MAX_UPLOAD_MB, SIZE, REF_TYPES, MAX_REF_MB, SHARE, MOTION, TABS, SECTIONS };
})();
if (typeof module !== 'undefined') module.exports = Rules;
