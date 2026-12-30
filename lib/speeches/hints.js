'use strict';
// Words that the speech model is told to expect in a recording: the motion, names and debate words. It then spells them
// right more often. The model reads only the first part of a long text (about 200 pieces of words), so the order matters.
const { get, all } = require('../db');
const { keyOf } = require('../motions/key');

// Only for the languages they are written in; a list in another language could turn the text into that language
const ENGLISH =
  'POI, point of information, rebuttal, extension, whip, status quo, counterfactual, burden of proof, ' +
  'opening government, closing opposition, Deputy Leader of Opposition, Member of Government';
const SERBIAN =
  'POI, pobijanje, ekstenzija, vip, status kvo, teret dokazivanja, prva vlada, druga opozicija, ' +
  'premijer, zamenik premijera, vođa opozicije, zamenik vođe opozicije';
const DEBATE = { en: ENGLISH, sr: SERBIAN, hr: SERBIAN, bs: SERBIAN };

// The info slide, when the motion is in the motion bank of one of the speaker's teams
function infoOf(userId, motion) {
  const key = keyOf(motion);
  return (
    all(
      `SELECT m.text, m.info FROM motions m JOIN team_speakers s ON s.team_id = m.team_id
      WHERE s.user_id = ? AND m.info <> ''`,
      userId,
    ).find(m => keyOf(m.text) === key)?.info || ''
  );
}
// The speaker and their partners; a group is too large for that
const namesOf = userId =>
  all(
    `SELECT name FROM users WHERE id = ? OR id IN (SELECT p.user_id FROM team_speakers s
      JOIN teams t ON t.id = s.team_id AND t.kind = 'team' JOIN team_speakers p ON p.team_id = t.id WHERE s.user_id = ?)
    ORDER BY id <> ?`,
    userId,
    userId,
    userId,
  ).map(u => u.name);

function hintsFor(speechId) {
  const s = get('SELECT user_id, guest_name, motion, language FROM speeches WHERE id = ?', speechId);
  const names = s.user_id ? namesOf(s.user_id) : [s.guest_name].filter(Boolean),
    info = s.user_id && s.motion ? infoOf(s.user_id, s.motion) : '';
  // What people typed can hold control characters. A NUL among them would stop the whole server when the text is passed on.
  return [s.motion, names.join(', '), DEBATE[s.language], info]
    .filter(Boolean)
    .join('. ')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .slice(0, 1000);
}

module.exports = { hintsFor };
