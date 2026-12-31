// The speeches of a team, grouped by tournament, and the lines that describe a speech in a list
import { label, speakerOf, state, tr } from '../core.js';
import { clock } from '../timer/timing.js';
import { HOMEWORK, isHomework, PLACES, pointsText, roundName, tournamentName } from './names.js';

export const PRACTICE = 'practice';
// Speech homework is one group, whatever the days of its speeches
const keyOf = s => {
  if (!s.tournament) return PRACTICE;
  return JSON.stringify(isHomework(s.tournament) ? [HOMEWORK, ''] : [s.tournament, s.tdate]);
};
export const inGroup = (s, key) => keyOf(s) === key;

// Tournaments with a date first, newest first; then those without a date, by their newest speech; practice last
export function tournaments(speeches = state.cur.talks.speeches) {
  const groups = new Map();
  for (const s of speeches) {
    const key = keyOf(s);
    const homework = isHomework(s.tournament);
    if (!groups.has(key)) groups.set(key, { key, homework, name: tournamentName(s), date: s.tdate, speeches: [] });
    const group = groups.get(key);
    if (s.tdate > group.date) group.date = s.tdate; // homework is placed by its newest day
    group.speeches.push(s);
  }
  const rank = g => (g.key === PRACTICE ? 2 : g.date ? 0 : 1),
    newest = g => Math.max(...g.speeches.map(s => s.uploaded));
  return [...groups.values()].sort(
    (a, b) => rank(a) - rank(b) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || newest(b) - newest(a),
  );
}
export const tournamentOf = s => tournaments().find(g => inGroup(s, g.key));

// By round, then by speaker
export function byRound(speeches) {
  const place = round => {
    const i = Rules.ROUNDS.indexOf(round);
    return i < 0 ? 99 : i; // without a round, last
  };
  return [...speeches].sort(
    (a, b) => place(a.round) - place(b.round) || whose(a).name.localeCompare(whose(b).name) || a.uploaded - b.uploaded,
  );
}
const whose = s => speakerOf(s.user) || { id: s.user, name: '?' };

// "Ana · Round 3 · PM · 1st place · 76 points", with what is known. speaker, round: false leaves that part out.
export const facts = (s, { speaker = true, round = true } = {}) =>
  [
    speaker ? label(whose(s)) : null,
    round && s.round ? roundName(s.round) : null,
    s.position,
    s.result ? tr(PLACES[s.result]) : null,
    s.points != null ? pointsText(s.points) : null,
  ]
    .filter(Boolean)
    .join(' · ');
// How far a speech is that has no transcript yet, or why it failed; nothing once it is ready
export const progress = s =>
  ({
    uploading: tr`Uploading…`,
    queued: tr`Waiting to be transcribed…` + aheadText(s.ahead),
    // A short recording is done in one go, so there is no number to show for it
    running: s.progress ? tr`Transcribing… ${Math.round(s.progress * 100)}%` : tr`Transcribing…`,
    failed: Lang.error(s.error),
  })[s.status] || '';
const aheadText = ahead =>
  !ahead ? '' : ' ' + (ahead === 1 ? tr`1 recording ahead.` : tr('{0} recordings ahead.', ahead));
export const underWay = s => ['uploading', 'queued', 'running'].includes(s.status);
// "7:12 long, 1043 words, 145 words per minute"
// Logged without a recording, so there is no transcript
const noRecording = s => s.status === 'done' && s.seconds === null && !s.words;
// A recording can still be added: there is none, or turning it into text failed
export const takesRecording = s => noRecording(s) || (s.status === 'failed' && s.seconds === null);
export function lengthOf(s) {
  if (noRecording(s)) return tr`No recording`;
  const pace = s.seconds >= 30 ? ', ' + tr`${Math.round((s.words / s.seconds) * 60)} words per minute` : '';
  return tr('{0} long, {1} words', clock(s.seconds || 0), s.words) + pace;
}
