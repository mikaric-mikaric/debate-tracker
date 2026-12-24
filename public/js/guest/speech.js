// One speech that was uploaded in this browser without signing in (#transcribe-12): its text, download, sharing, comments
import { $, api, confirmDelete, copyText, dayOf, dialog, el, pad, state, toast, tr, update } from '../core.js';
import { linkBox, sharedLink } from '../sharing/share.js';
import { visitorComment } from '../sharing/visitor-comment.js';
import { progress, underWay } from '../speeches/groups.js';
import { clock } from '../timer/timing.js';
import { later, stopWaiting } from './transcribe.js';

const SOON = 4, // seconds between two looks while it is not ready
  COMMENTS = 20; // and for new comments, while it is shared

export async function ownSpeech(id) {
  const page = state.seq,
    address = '/guest/speeches/' + id,
    main = el('main', { id: 'guest', className: 'in' });
  let asked = 0,
    wait = SOON;
  // Also used after a change; an answer that was overtaken by a newer question is left out
  const load = async () => {
    if (page !== state.seq) return;
    const n = ++asked;
    let s, error;
    try {
      s = await api('GET', address);
    } catch (e) {
      error = e;
    }
    if (page !== state.seq || n !== asked) return;
    if (error) {
      if (error.status === 404) {
        stopWaiting();
        return gone();
      }
      return later(page, wait || SOON, load); // a failed look shows nothing
    }
    if (!main.isConnected) $('view').replaceChildren(main);
    update(main, s, () => contents(s, address, load));
    wait = underWay(s) ? SOON : s.key ? COMMENTS : 0;
    if (wait) later(page, wait, load);
    else stopWaiting();
  };
  const gone = () => {
    main.replaceChildren(
      backLink(),
      el('p', { textContent: tr`This speech is not in this browser. It may have been deleted.` }),
    );
    delete main.signature;
    if (!main.isConnected) $('view').replaceChildren(main);
  };
  await load();
}

const backLink = () =>
  el('a', { href: '#transcribe', id: 'g-back', className: 'back', textContent: '← ' + tr`All your speeches` });

// "7:12 long, 1043 words, 145 words per minute", as on the speech of a team (speeches/speech.js)
function lengthOf(s) {
  const pace = s.seconds >= 30 ? ', ' + tr`${Math.round((s.words / s.seconds) * 60)} words per minute` : '';
  return tr('{0} long, {1} words', clock(s.seconds || 0), s.words) + pace;
}

function contents(s, address, load) {
  const done = s.status === 'done',
    title = s.title || tr`Speech`;
  return [
    backLink(),
    el('h1', { textContent: title }),
    el('p', {
      className: 'facts',
      textContent: [s.name, dayOf(s.uploaded), done ? lengthOf(s) : null].filter(Boolean).join(' · '),
    }),
    ...(done
      ? transcript(s, address, load)
      : [el('p', { className: s.status === 'failed' ? 'bad' : 'soft', textContent: progress(s) })]),
    el(
      'div',
      { className: 'acts' },
      el('button', { className: 'mini', id: 'g-del', textContent: tr`Delete`, onclick: () => remove(address, title) }),
    ),
  ];
}

function transcript(s, address, load) {
  const button = (id, textContent, onclick) => el('button', { className: 'mini', id, textContent, onclick });
  return [
    el(
      'div',
      { className: 'acts' },
      button('g-download', tr`Download`, () => download(s)),
      button('g-copy', tr`Copy transcript`, () => copyText(s.transcript, tr`Transcript copied.`)),
      button('g-edit', tr`Edit transcript`, () => edit(s, address, load)),
    ),
    sharing(s, address, load),
    el('div', { className: 'read plain-read' }, ...s.transcript.split(/\n{2,}/).map(p => el('p', { textContent: p }))),
    s.key || s.comments.length
      ? el(
          'section',
          { className: 'visitors' },
          el('h2', { textContent: tr`Comments from visitors` }),
          s.comments.length
            ? el(
                'ul',
                { className: 'notes' },
                ...s.comments.map(c => visitorComment(c, load, `${address}/comments/${c.id}`)),
              )
            : el('p', { className: 'soft', textContent: tr`No comments yet.` }),
        )
      : null,
  ];
}

function sharing(s, address, load) {
  const set = async on => {
    await api('PUT', address + '/share', { on });
    await load();
  };
  if (!s.key) {
    const share = el('button', { className: 'main', id: 'g-share', textContent: tr`Share with a link` });
    share.onclick = async () => {
      share.disabled = true;
      try {
        await set(true);
      } catch (e) {
        toast(e.message);
      }
      share.disabled = false;
    };
    return el(
      'div',
      { className: 'share-line' },
      el('p', { textContent: tr`Not shared. Only this browser can open it.` }),
      share,
    );
  }
  const stop = () =>
    dialog(tr`Stop sharing?`, [], () => set(false), {
      text: tr`The link stops working, and sharing again makes a new link.`,
      button: tr`Stop sharing`,
    });
  return el(
    'div',
    { className: 'share-line' },
    el('p', { textContent: tr`Shared: anyone with the link can read the text and comment on it.` }),
    linkBox('g-link', sharedLink('speech', s.key)),
    el('button', { className: 'mini', id: 'g-stop', textContent: tr`Stop sharing`, onclick: stop }),
  );
}

function edit(s, address, load) {
  dialog(tr`Edit transcript`, [['transcript', tr`Transcript`, 'area', s.transcript]], async v => {
    await api('PATCH', address, v);
    await load();
  });
  $('f-transcript').rows = 14;
}

const remove = (address, title) =>
  confirmDelete(
    tr`Delete speech?`,
    tr`"${title}", its transcript and its comments will be deleted. This cannot be undone.`,
    async () => {
      await api('DELETE', address);
      location.hash = 'transcribe';
    },
  );

// The text as a file, made here in the browser
function download(s) {
  const d = new Date(s.uploaded),
    day = [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-'),
    safe = [...(s.title || '').replace(/[\\/:*?"<>|\p{Cc}]/gu, '')].slice(0, 80).join('').trim();
  const lines = [s.title || null, [s.name, dayOf(s.uploaded)].filter(Boolean).join(', '), '', s.transcript];
  const url = URL.createObjectURL(
    new Blob([lines.filter(x => x !== null).join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }),
  );
  el('a', { href: url, download: (safe || 'speech-' + day) + '.txt' }).click();
  URL.revokeObjectURL(url);
}
