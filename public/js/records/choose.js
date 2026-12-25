// The dialog that finds the right Debate Directory profile for a speaker: by another name, by its link, or none at all
import { $, api, dialog, el, refresh, tr } from '../core.js';

export function chooseProfile(s, record) {
  const save = async values => {
    await api('PUT', `/users/${s.id}/directory`, values);
    await refresh();
  };
  const wanted = dialog(
    tr`Find the right profile`,
    [['value', tr`Name on tabs, or a Debate Directory link`, 'text']],
    save, // { value }
    {
      text: tr`Use this if the record belongs to someone else with the same name, or if tournaments spell the name differently.`,
      button: tr`Look up`,
    },
  );
  const other = (id, textContent, choice) =>
    el('button', {
      type: 'button',
      className: 'mini',
      id,
      textContent,
      onclick: async () => {
        try {
          await save({ choice });
          if (wanted()) $('dlg').close();
        } catch (e) {
          if (wanted()) $('err').textContent = e.message;
        }
      },
    });
  $('fields').append(
    el(
      'div',
      { className: 'acts' },
      other('dir-auto', tr`Use account name`, 'auto'),
      record.status === 'off' ? null : other('dir-off', tr`Show no record`, 'off'),
    ),
  );
}
