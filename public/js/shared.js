// Pages that open from a shared link, for anyone or for people signed in to this site: one speech, with comments from
// visitors, or a coach's page of shared debates, materials and files. People who are not signed in see them without the menu.
import { state, $, api, confirmDelete, copyText, dayOf, deleteButton, el, nice, toast, tr } from './core.js';
import { login } from './auth.js';
import { about, readText, reader } from './files.js';
import { PLACES } from './speeches.js';

export const sharedHash = () => /^#shared\/(speech|library)\/([\w-]+)$/.exec(location.hash);
export const sharedLink = (kind, key) => `${location.origin}/#shared/${kind}/${key}`;
// Who can see something: the same three choices for speeches, debates, materials and files
export const shareChoices = () => [
  ['', tr`Only the team`],
  ['public', tr`Anyone with the link`],
  ['users', tr`Only people signed in to this site, with the link`],
];
// Where a coach's shared things show: on their own page of shared materials, which has one link
export const sharedNote = share =>
  share === 'public'
    ? tr`On your shared page, for anyone with the link.`
    : share === 'users'
      ? tr`On your shared page, for people signed in to this site.`
      : '';
// A read-only box with the link, and a button that copies it
export const linkBox = (id, url, label = tr`Link`) =>
  el(
    'form',
    { className: 'pf-row share-link', onsubmit: e => e.preventDefault() },
    el(
      'label',
      {},
      label,
      el('input', { type: 'text', id, readOnly: true, value: url, onfocus: e => e.target.select() }),
    ),
    el('button', {
      className: 'main',
      type: 'button',
      id: id + '-copy',
      textContent: tr`Copy link`,
      onclick: () => copyText(url, tr`Link copied.`),
    }),
  );

const signIn = () => {
  try {
    sessionStorage.setItem('after-sign-in', location.hash); // also kept through Google sign-in
  } catch {}
  login();
};
let reading = null; // a text file of the library, shown on the page: { id, text, type, title }

function frame(...content) {
  if (!state.me) $('nav').hidden = $('notice').hidden = true;
  $('view').replaceChildren(
    el(
      'main',
      { className: 'in shared', id: 'public' },
      state.me
        ? null
        : el(
            'div',
            { className: 'row public-top' },
            el('strong', { className: 'brand', textContent: 'Debate tracker' }),
            el('button', { className: 'mini', id: 'public-in', textContent: tr`Sign in`, onclick: signIn }),
          ),
      ...content.filter(Boolean),
    ),
  );
}
const problem = (e, what) =>
  e.status === 401
    ? [
        el('h1', { textContent: what }),
        el('p', { textContent: tr`This is shared only with people signed in to this site.` }),
        el('button', { className: 'main', id: 'public-sign', textContent: tr`Sign in`, onclick: signIn }),
      ]
    : [
        el('h1', { textContent: what }),
        el('p', {
          className: 'empty',
          textContent:
            e.status === 404 ? tr`This link does not work. It may have been turned off or replaced.` : e.message,
        }),
      ];

export async function sharedView(m) {
  const [, kind, key] = m,
    mine = ++state.seq;
  state.again = () => sharedView(m);
  try {
    const d = await api('GET', `/public/${kind === 'speech' ? 'speeches' : 'library'}/${key}`);
    if (mine !== state.seq) return;
    kind === 'speech' ? speechPage(key, d) : libraryPage(key, d);
  } catch (e) {
    if (mine !== state.seq) return;
    frame(...problem(e, kind === 'speech' ? tr`Shared speech` : tr`Shared materials`));
  }
}
const again = () => sharedView(sharedHash());

/* ---------- one speech ---------- */
function speechPage(key, s) {
  const round = s.round ? (/^[1-9]$/.test(s.round) ? tr`Round ${s.round}` : s.round) : '';
  const facts = [
    s.speaker,
    s.position,
    s.result ? tr(PLACES[s.result]) : null,
    s.points != null ? tr('{0} points', s.points) : null,
    s.tdate ? nice(s.tdate) : null,
  ].filter(Boolean);
  const form = s.guests
    ? el(
        'form',
        { id: 'v-form', className: 'visit-form', noValidate: true },
        el('h3', { textContent: tr`Leave a comment` }),
        s.signedIn
          ? null
          : el(
              'label',
              {},
              tr`Your name`,
              el('input', { type: 'text', id: 'v-name', autocomplete: 'name', maxLength: 60 }),
            ),
        el('label', {}, tr`Comment`, el('textarea', { id: 'v-text', rows: 4 })),
        el('p', { className: 'bad', id: 'v-err', role: 'alert' }),
        el('button', { className: 'main', id: 'v-send', textContent: tr`Add comment` }),
        s.signedIn
          ? null
          : el('p', {
              className: 'soft',
              textContent: tr`Your name and comment are shown to everyone who can read this speech.`,
            }),
      )
    : null;
  if (form)
    form.onsubmit = async e => {
      e.preventDefault();
      $('v-send').disabled = true;
      $('v-err').textContent = '';
      try {
        await api('POST', `/public/speeches/${key}/comments`, { name: $('v-name')?.value, text: $('v-text').value });
        toast(tr`Your comment is added.`);
        await again();
      } catch (x) {
        $('v-err').textContent = x.message;
        $('v-send').disabled = false;
      }
    };
  frame(
    el('h1', { textContent: (s.tournament || tr`Practice speech`) + (round ? ', ' + round : '') }),
    el('p', { className: 'facts', textContent: facts.join(' \u00b7 ') }),
    s.motion ? el('p', { className: 'motion', textContent: s.motion }) : null,
    el('p', {
      className: 'soft',
      textContent:
        (s.share === 'users'
          ? tr`Shared with people signed in to this site.`
          : tr`Shared with anyone who has the link.`) + (s.team ? ' ' + tr`You can also open it in your team.` : ''),
    }),
    el('h2', { className: 'read-h', textContent: tr`Transcript` }),
    el('div', { className: 'read plain-read' }, ...s.transcript.split(/\n{2,}/).map(p => el('p', { textContent: p }))),
    el(
      'section',
      { className: 'visitors' },
      el('h2', { textContent: tr`Comments from visitors` }),
      s.comments.length
        ? el('ul', { className: 'notes' }, ...s.comments.map(c => visitorNote(c, again)))
        : el('p', { className: 'soft', textContent: s.guests ? tr`No comments yet.` : tr`Comments are turned off.` }),
      form,
    ),
  );
}
// One comment from outside the team. Used here and on the team's own speech page.
export function visitorNote(c, after) {
  return el(
    'li',
    {},
    el(
      'p',
      { className: 'by' },
      el('strong', { textContent: c.name + (c.mine ? ' ' + tr`(you)` : '') }),
      ' ' + (c.guest ? tr`guest` + ', ' : '') + dayOf(c.created),
    ),
    el('p', { textContent: c.text }),
    c.can
      ? el(
          'div',
          { className: 'acts' },
          deleteButton(
            'vc-del-' + c.id,
            '',
            () =>
              confirmDelete(tr`Delete comment?`, tr`This cannot be undone.`, async () => {
                await api('DELETE', '/visitor-comments/' + c.id);
                await after();
              }),
            tr`Delete comment`,
          ),
        )
      : null,
  );
}

/* ---------- a coach's page of shared materials ---------- */
function libraryPage(key, d) {
  const url = (r, save) => `/api/public/library/${key}/files/${r.id}` + (save ? '?download=1' : '');
  if (reading && !d.refs.some(r => r.id === reading.id)) reading = null;
  const read = async r => {
    if (reading?.id === r.id) {
      reading = null;
      libraryPage(key, d);
      return $('lr-' + r.id)?.focus();
    }
    try {
      reading = { id: r.id, title: r.title, type: r.type, text: await readText(url(r)) };
      libraryPage(key, d);
      $('lib-view')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      $('lr-' + r.id)?.focus({ preventScroll: true }); // the page was drawn again
    } catch (e) {
      toast(e.message);
    }
  };
  const item = (title, link, linkText, note) =>
    el(
      'li',
      {},
      // The name and its link side by side with a gap, or on two lines when they do not fit
      el(
        'div',
        { className: 'lib-head' },
        el('b', { textContent: title }),
        el('a', { href: link, target: '_blank', rel: 'noopener', textContent: linkText }),
      ),
      note ? el('p', { className: 'note', textContent: note }) : null,
    );
  // Each kind has its own panel, so the three are told apart at a glance
  const block = (kind, title, list, empty) =>
    el(
      'section',
      { className: 'lib ' + kind },
      el('h2', { textContent: title }),
      list.length ? el('ul', { className: 'refs' }, ...list) : el('p', { className: 'soft', textContent: empty }),
    );
  frame(
    el('h1', { textContent: tr`Shared by ${d.coach}` }),
    el('p', {
      className: 'soft',
      textContent: d.speaker
        ? tr`Files that this speaker shares.`
        : tr`Debates, materials and files that this coach shares.`,
    }),
    d.hidden
      ? el(
          'p',
          { className: 'more' },
          tr`Signing in shows ${d.hidden} more.` + ' ',
          el('button', { className: 'mini', id: 'lib-sign', textContent: tr`Sign in`, onclick: signIn }),
        )
      : null,
    d.speaker
      ? null
      : block(
          'lib-debates',
          tr`Debates to watch`,
          d.debates.map(x => item(x.motion, x.link, tr`Watch on YouTube`, x.comment)),
          tr`No debates shared.`,
        ),
    d.speaker
      ? null
      : block(
          'lib-materials',
          tr`Learning materials`,
          d.materials.map(x =>
            x.file
              ? item(
                  x.comment || x.link,
                  `/api/public/library/${key}/items/${x.id}/file`,
                  x.file === 'pdf' ? tr`Open file` : tr`Download`,
                )
              : item(
                  x.comment || x.link,
                  x.link,
                  x.comment ? x.link.replace(/^https?:\/\/(www\.)?/, '').slice(0, 70) : tr`Open link`,
                ),
          ),
          tr`No materials shared.`,
        ),
    block(
      'lib-files',
      tr`Files`,
      d.refs.map(r =>
        el(
          'li',
          {},
          el('b', { textContent: r.title }),
          el('p', { className: 'soft', textContent: about(r) }),
          r.note ? el('p', { className: 'note', textContent: r.note }) : null,
          el(
            'div',
            { className: 'acts' },
            r.type === 'pdf'
              ? el('a', {
                  className: 'mini',
                  href: url(r),
                  target: '_blank',
                  rel: 'noopener',
                  textContent: tr`Open`,
                  ariaLabel: tr`Open ${r.title}`,
                })
              : el('button', {
                  className: 'mini',
                  id: 'lr-' + r.id,
                  textContent: reading?.id === r.id ? tr`Close` : tr`Read`,
                  ariaLabel: reading?.id === r.id ? tr`Close ${r.title}` : tr`Read ${r.title}`,
                  onclick: () => read(r),
                }),
            el('a', {
              className: 'mini',
              href: url(r, true),
              download: r.name,
              textContent: tr`Download`,
              ariaLabel: tr`Download ${r.title}`,
            }),
          ),
        ),
      ),
      tr`No files shared.`,
    ),
    reading ? reader('lib-view', reading) : null,
  );
}
