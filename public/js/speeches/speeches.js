// The Speeches tab. A speech belongs to its speaker. The tab groups them by tournament, newest first; a tournament lists
// its rounds, and a round opens its speech.
import { $, api, el, inTeam, nice, state, tr, update, visit } from '../core.js';
import { downloadButton } from './download.js';
import { byRound, facts, inGroup, PRACTICE, progress, tournamentOf, tournaments, underWay } from './groups.js';
import { roundName, tournamentName } from './names.js';
import {
  at,
  checkPlace,
  followChanges,
  fullSpeech,
  markSeen,
  openSpeech,
  place,
  startAgain,
  toTournament,
  toTournaments,
  where,
} from './place.js';
import { speechView } from './speech.js';

// The Upload tab needs the same list, for the names of tournaments
export async function loadSpeeches(team) {
  const talks = await api('GET', `/teams/${team}/speeches`); // { ready, speeches }
  await followChanges(talks.speeches);
  return { talks };
}
export const beingTranscribed = () => state.cur.talks?.speeches.some(underWay);

export const speeches = {
  name: 'speeches',
  title: () => tr`Speeches`,
  part: 'speeches',
  load: loadSpeeches,
  draw,
  start: startAgain,
  open: toTournaments,
  at,
  where,
  busy: beingTranscribed,
  badge: () => state.teams.find(t => t.id === state.cur?.id)?.fresh || 0,
};

function draw() {
  const { talks, speakers } = state.cur,
    box = $('speeches');
  if (!talks) return update(box, 'loading', () => [el('p', { className: 'soft', textContent: tr`Loading…` })]);
  checkPlace(talks.speeches, inGroup);
  const { speech, tournament } = place,
    full = speech && fullSpeech(speech);
  const open = speech && talks.speeches.find(s => s.id === speech);
  // An open speech is drawn from less than the list. Marking it as seen changes the list, but nothing on the screen,
  // and drawing again would replace what the reader is using.
  const shows = open ? [{ ...open, fresh: false }, tournamentOf(open).name, talks.ready] : talks;
  update(box, [place, shows, full, speakers, state.me.id], () =>
    open
      ? speechView(open, full)
      : [
          el('div', { className: 'row' }, el('h2', { textContent: tr`Speeches` })),
          el('p', { className: 'soft', id: 'talk-note', textContent: transcriptionNote() }),
          newest(),
          ...(tournament
            ? roundList(tournaments().find(g => g.key === tournament))
            : [...tournamentList(), downloadButton()]),
        ],
  );
  // Only here, where it is shown: a speech left open on this tab is not seen while the reader is on another one
  if (full) markSeen(open);
}
export const transcriptionNote = () =>
  state.cur.talks.ready
    ? tr`Recordings are transcribed on this server and then deleted. Your team can read the transcripts and leave feedback.`
    : tr`Transcription is not set up on this server yet.` +
      (state.me.role === 'admin' ? ' ' + tr`The README explains how.` : '');
const newMark = text => el('em', { className: 'new', textContent: text });
const stateLine = (s, otherwise = '') =>
  el('small', { className: s.status === 'failed' ? 'bad' : '', textContent: progress(s) || otherwise });

// Quick ways back into self-study: a speaker's own three newest; for coaches and admins, the team's
function newest() {
  const own = inTeam(),
    list = state.cur.talks.speeches
      .filter(s => !own || s.user === state.me.id)
      .sort((a, b) => b.uploaded - a.uploaded)
      .slice(0, 3);
  if (!list.length) return null;
  return el(
    'section',
    { className: 'recent' },
    el('h3', { textContent: own ? tr`Your newest speeches` : tr`Newest speeches` }),
    el(
      'ol',
      {},
      ...list.map(s =>
        el(
          'li',
          {},
          el(
            'button',
            { id: 'recent-' + s.id, onclick: () => openSpeech(s) },
            el('b', { textContent: tournamentName(s) }),
            s.fresh ? newMark(tr`New`) : null,
            el('span', { textContent: facts(s, { speaker: !own }) }),
            stateLine(s, s.tdate ? nice(s.tdate) : ''),
          ),
        ),
      ),
    ),
  );
}
function tournamentList() {
  const groups = tournaments();
  if (!groups.length)
    return [el('p', { className: 'empty', textContent: tr`No speeches yet. Add one in the Upload speech tab.` })];
  const open = g => {
    toTournament(g.key);
    visit();
    $('back-tours')?.focus();
  };
  return [
    el('h3', { className: 'tour-h', textContent: tr`Tournaments` }),
    el(
      'ul',
      { className: 'tours' },
      ...groups.map((g, i) =>
        el(
          'li',
          {},
          el(
            'button',
            { id: 'tour-' + i, onclick: () => open(g) },
            el('b', { textContent: g.name }),
            g.speeches.some(s => s.fresh) ? newMark(tr`${g.speeches.filter(s => s.fresh).length} new`) : null,
            el('span', { textContent: g.key === PRACTICE || g.homework ? '' : g.date ? nice(g.date) : tr`No date` }),
            el('small', {
              textContent: g.speeches.length === 1 ? tr`1 speech` : tr('{0} speeches', g.speeches.length),
            }),
          ),
        ),
      ),
    ),
  ];
}
function roundList(g) {
  const back = () => {
    toTournaments();
    visit();
  };
  return [
    el('button', { className: 'back', id: 'back-tours', textContent: '← ' + tr`All tournaments`, onclick: back }),
    el('h3', { className: 'tour-h', textContent: g.name + (g.date && !g.homework ? ', ' + nice(g.date) : '') }),
    el(
      'ul',
      { className: 'rounds' },
      ...byRound(g.speeches).map(s =>
        el(
          'li',
          {},
          el(
            'button',
            { id: 'round-' + s.id, onclick: () => openSpeech(s) },
            el('b', { textContent: roundName(s.round) }),
            s.fresh ? newMark(tr`New`) : null,
            el('span', { textContent: facts(s, { round: false }) }),
            s.motion ? el('span', { className: 'motion', textContent: s.motion }) : null,
            // homework speeches are from different days, so each says which
            stateLine(s, g.homework && s.tdate ? nice(s.tdate) : ''),
          ),
        ),
      ),
    ),
  ];
}
