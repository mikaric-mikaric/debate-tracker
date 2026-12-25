// Downloading speeches as Markdown: a speaker their own, a coach those of their pupils. All in one file, or a zip with a
// file for each tournament or each pupil. The files are made here in the browser, in the language of the page.
import { $, api, dialog, el, field, inTeam, nice, safeName, saveFile, select, state, today, tr } from '../core.js';
import { byRound, tournaments } from './groups.js';
import { PLACES } from './names.js';
import { zip } from './zip.js';

const EVERYONE = 'all';
const oneLine = text => text.replace(/\s+/g, ' ').trim();

// The button under the list, when there is something to download
export function downloadButton() {
  const own = inTeam(),
    { speeches } = state.cur.talks;
  if (!speeches.some(s => !own || s.user === state.me.id)) return null;
  return el(
    'div',
    { className: 'talk-down' },
    el('button', {
      className: 'main',
      id: 'talk-download',
      textContent: own ? tr`Download my speeches` : tr`Download speeches`,
      onclick: choose,
    }),
  );
}

function choose() {
  const own = inTeam(),
    { id: team, name: teamName, speakers } = state.cur,
    people = own ? speakers.filter(p => p.id === state.me.id) : speakers,
    several = people.length > 1;
  dialog(
    own ? tr`Download my speeches` : tr`Download speeches`,
    [
      several ? ['who', tr`Whose speeches`, [[EVERYONE, tr`Everyone`], ...people.map(p => [p.id, p.name])]] : null,
      [
        'files',
        tr`Files`,
        [
          ['one', tr`All speeches in one file`],
          ['tournaments', tr`A zip with one file for each tournament`],
          ...(several ? [['pupils', tr`A zip with one file for each pupil`]] : []),
        ],
      ],
      [
        'comments',
        tr`Coach comments`,
        id =>
          field(
            tr`Coach comments`,
            select({ id }, [
              ['yes', tr`Include them`],
              ['no', tr`Leave them out`],
            ]),
          ),
      ],
    ].filter(Boolean),
    async ({ who = EVERYONE, files, comments }) => {
      const chosen = people.filter(p => who === EVERYONE || String(p.id) === who),
        list = [];
      // One person at a time, so that no answer is very large
      for (const p of chosen) {
        const { speeches } = await api('GET', `/teams/${team}/speeches/texts/${p.id}`);
        if (!$('dlg').open) return; // cancelled meanwhile
        for (const s of speeches) {
          const text = asText(s, own ? '' : p.name, comments === 'yes');
          if (text) list.push({ ...s, text });
        }
      }
      if (!list.length) throw new Error(tr`There are no speeches to download.`);
      const title = [tr`Speeches`, chosen.length > 1 ? teamName : chosen[0].name, today()].join(' - '),
        file = safeName(title);
      if (files === 'one') return saveFile(file + '.md', markdown(byPerson(list, chosen).flatMap(([, own]) => own)));
      const parts =
        files === 'pupils'
          ? byPerson(list, chosen).map(([p, own]) => [p.name, own])
          : tournaments(list).map(g => [[g.date, g.name].filter(Boolean).join(' '), byRound(g.speeches)]);
      saveFile(file + '.zip', zip(named(parts)));
    },
    { button: tr`Download` },
  );
  // One file for each pupil makes sense only for everyone
  if (several)
    $('f-who').onchange = () => {
      const alone = $('f-who').value !== EVERYONE;
      $('f-files').querySelector('[value=pupils]').disabled = alone;
      if (alone && $('f-files').value === 'pupils') $('f-files').value = 'one';
    };
}

// Each person's speeches, in the order of the page: newest tournament first, and its rounds in order
const byPerson = (list, people) =>
  people
    .map(p => [p, tournaments(list.filter(s => s.user === p.id)).flatMap(g => byRound(g.speeches))])
    .filter(([, own]) => own.length);
// The files of a zip. Two pupils or tournaments with the same name get a number.
function named(parts) {
  const used = new Set();
  return parts.map(([title, speeches]) => {
    const base = safeName(title) || tr`Speeches`;
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n})`;
    used.add(name.toLowerCase());
    return [name + '.md', markdown(speeches)];
  });
}

/* ---------- the text of a file ---------- */
const markdown = speeches => speeches.map(s => s.text).join('\n\n---\n\n') + '\n';
// One speech. A field without data is left out; a speech without any has no text. speaker: only for coaches.
function asText(s, speaker, withComments) {
  const short = [
    [tr`Motion`, s.motion],
    [tr`Position`, s.position],
    [tr`Result`, s.result && tr(PLACES[s.result])],
    [tr`Speaker points`, s.points == null ? '' : String(s.points)],
    [tr`Tournament name`, s.tournament],
    [tr`Round`, s.round],
    [tr`Tournament date`, s.tdate && nice(s.tdate)],
  ];
  const long = [
    [tr`Speech transcript`, s.transcript.trim()],
    [tr`Coach comments`, withComments ? coachComments(s) : ''],
  ];
  const fields = [
    ...short.filter(([, value]) => value).map(([name, value]) => `**${name}:** ${oneLine(value)}`),
    ...long.filter(([, value]) => value).map(([name, value]) => `**${name}:**\n\n${value}`),
  ];
  if (!fields.length) return '';
  if (speaker) fields.unshift(`**${tr`Speaker name`}:** ${oneLine(speaker)}`);
  return fields.join('\n\n');
}
// The coach feedback, then the coach's comments. One on a paragraph starts with the beginning of that paragraph.
function coachComments(s) {
  const list = s.comments.map(c => {
    const about = oneLine(c.quote),
      start = about.length > 100 ? about.slice(0, 100) + '…' : about;
    return '- ' + (start ? `“${start}”: ` : '') + c.text.trim().replace(/\n/g, '\n  ');
  });
  return [s.coach.trim(), list.join('\n')].filter(Boolean).join('\n\n');
}
