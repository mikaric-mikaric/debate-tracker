// The speeches that people uploaded without an account, on the control panel: reading and deleting them
import { $, api, confirmDelete, dayOf, dialog, el, fill, refreshTeams, state, toast, tr } from '../core.js';
import { sizeOf } from '../references/files.js';
import { clock } from '../timer/timing.js';
import { cell, rowButton, section, table } from './parts.js';

const titleOf = s => s.title || tr`Speech`;

// first: what GET /api/admin/guest-speeches answered
export function guestSpeechesSection(first) {
  const { count, size } = first,
    box = el('div');
  let speeches = first.speeches,
    more = first.more;
  const showMore = async e => {
    e.target.disabled = true;
    try {
      const next = await api('GET', '/admin/guest-speeches?before=' + speeches.at(-1).id);
      speeches = [...speeches, ...next.speeches];
      more = next.more;
      draw();
      $('gs-more')?.focus();
    } catch (x) {
      e.target.disabled = false;
      toast(x.message);
    }
  };
  const draw = () =>
    fill(
      box,
      table([tr`Title`, tr`Name`, tr`Uploaded`, tr`Length`, ''], speeches.map(row)),
      more ? el('button', { className: 'mini', id: 'gs-more', textContent: tr`Show more`, onclick: showMore }) : null,
    );
  if (count) draw();
  return section(
    tr`Guest speeches`,
    count
      ? el('button', { className: 'mini', id: 'gs-old', textContent: tr`Delete old ones`, onclick: deleteOld })
      : null,
    el('p', {
      className: 'soft',
      textContent: tr`Speeches that people uploaded without an account. They stay until they or an admin deletes them.`,
    }),
    count
      ? el('p', { textContent: (count === 1 ? tr`1 speech` : tr('{0} speeches', count)) + ', ' + sizeOf(size) })
      : el('p', { className: 'empty', textContent: tr`No guest speeches.` }),
    count ? box : null,
  );
}
function row(s) {
  const button = (name, textContent, onclick) =>
    Object.assign(rowButton(textContent, titleOf(s), onclick), { id: `gs-${name}-${s.id}` });
  return [
    cell('', titleOf(s)),
    cell(tr`Name`, s.name),
    cell(tr`Uploaded`, dayOf(s.uploaded)),
    cell(tr`Length`, s.status === 'done' ? clock(s.seconds || 0) : ''),
    cell(
      '',
      s.status === 'done' ? button('open', tr`Open`, () => open(s)) : null,
      button('del', tr`Delete`, () => remove(s)),
    ),
  ];
}
async function open(s) {
  const page = state.seq;
  try {
    const { transcript } = await api('GET', '/speeches/' + s.id);
    if (page !== state.seq || $('dlg').open) return; // the reader has gone on to something else
    dialog(titleOf(s), [], () => {}, { single: true, button: tr`Close`, text: transcript });
    $('dlg').scrollTop = 0; // a long text starts at its beginning, not at the button
  } catch (e) {
    toast(e.message);
  }
}
const remove = s =>
  confirmDelete(
    tr`Delete speech?`,
    tr`The speech "${titleOf(s)}" of a guest will be deleted for good, with its link and comments.`,
    async () => {
      await api('DELETE', '/speeches/' + s.id);
      await refreshTeams();
    },
  );
const deleteOld = () =>
  dialog(
    tr`Delete old guest speeches?`,
    [['before', tr`Uploaded before`, 'date']],
    async values => {
      const { deleted } = await api('DELETE', '/admin/guest-speeches', values);
      await refreshTeams();
      toast(tr`Deleted: ${deleted}`);
    },
    {
      text: tr`Guest speeches uploaded before this day are deleted for good, with their links and comments.`,
      button: tr`Delete`,
    },
  );
