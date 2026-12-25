// The dialog that adds a reference file, or changes what is known about it: its title, when pupils see it, and sharing
import { $, api, dialog, el, field, fill, pad, refresh, select, state, teamBoxes, ticked, tr } from '../core.js';
import { shareChoices } from '../sharing/share.js';

// The value of a date and time box, in the reader's own time zone
const localTime = ms => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function editFile(r) {
  // A speaker's file shows at once, so it has no date or debate to wait for, and goes into this team only
  const simple = !state.cur.manage || r?.by != null;
  const waitFor = [
    ...state.cur.debates.map(d => [d.id, tr`Debate: ${d.motion}`]),
    ...state.cur.materials.map(d => [d.id, tr`Material: ${d.comment || d.link}`]),
  ].map(([id, text]) => [id, text.slice(0, 120)]);

  const file = r
      ? null
      : el('input', { type: 'file', id: 'r-file', accept: '.pdf,.md,.txt,application/pdf,text/markdown,text/plain' }),
    title = el('input', { type: 'text', id: 'r-title', autocomplete: 'off', value: r?.title || '' }),
    note = el('textarea', { id: 'r-note', rows: 3, value: r?.note || '' }),
    at = el('input', { type: 'datetime-local', id: 'r-at', value: r?.at ? localTime(r.at) : '' }),
    item = select({ id: 'r-item' }, [['', tr`No, only the time counts`], ...waitFor], r?.item || ''),
    share = select({ id: 'r-share' }, shareChoices(), r?.share || '');
  // Several teams at once, as for debates and materials. A file that waits for a debate goes into this team only.
  const teams = r || simple ? null : teamBoxes(false, 'r-teams');
  item.onchange = () => {
    if (teams) teams.hidden = !!item.value;
  };

  dialog(r ? tr`Edit file` : tr`Add file`, [], async (_, wanted) => {
    const values = {
      title: title.value,
      note: note.value,
      at: !simple && at.value ? new Date(at.value).getTime() : null,
      item: !simple && item.value ? +item.value : null,
      share: share.value,
    };
    if (at.value && isNaN(values.at)) throw new Error(tr`The date is not valid.`);
    if (r) await api('PATCH', '/references/' + r.id, values);
    else {
      const id = await send(file.files[0]);
      if (!wanted()) return; // the server deletes a file that nothing names
      const into = teams && !item.value ? ticked(teams) : [state.cur.id];
      await api('POST', '/references', { ...values, file: id, teams: into });
    }
    await refresh();
  });
  fill(
    $('fields'),
    file ? field(tr`File (PDF, Markdown or text, up to 20 MB)`, file) : null,
    field(tr`Title (optional)`, title, r ? null : tr`Without one, the file name is used.`),
    field(tr`Description (optional)`, note),
    simple ? null : el('h3', { textContent: tr`When pupils see it` }),
    simple ? null : field(tr`From this date and time (optional)`, at, tr`Empty: from now.`),
    !simple && waitFor.length
      ? field(
          tr`Only after they finish (optional)`,
          item,
          tr`Each pupil sees the file once they tick off this debate or material.`,
        )
      : null,
    teams,
    field(
      tr`Also share it outside the team`,
      share,
      simple
        ? tr`Shared files show on the shared page of whoever added them.`
        : tr`Shared files show on your page of shared materials from their date and time. Waiting for a debate or material is only for pupils.`,
    ),
  );
  item.onchange();
  (file || title).focus();
}
// Sends the file itself first. The server gives the number that the reference then names.
async function send(file) {
  if (!file) throw new Error(tr`Choose a file to add.`);
  if (file.size > Rules.MAX_REF_MB * 1024 * 1024) throw new Error(tr`This file is larger than 20 MB.`);
  const { id } = await api('POST', '/ref-files?name=' + encodeURIComponent(file.name), file);
  return id;
}
