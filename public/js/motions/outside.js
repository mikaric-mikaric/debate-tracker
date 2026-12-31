// What motions from Debate Directory and from speeches have in common. They are not in the database one by one, so they
// are known by their text; a pupil's mark is kept for that text.
import { api, nice, state } from '../core.js';
import { shownTournament } from '../speeches/names.js';

// A short, steady name for a motion's buttons, from its text
const idOf = key => {
  let h = 5381;
  for (const c of key) h = (h * 33) ^ c.charCodeAt(0);
  return 'x' + (h >>> 0).toString(36);
};
export const withId = m => ({ ...m, id: idOf(m.key) });
// Its tournament, round, date and motion types
export const about = m =>
  [shownTournament(m.tournament), m.round, m.date ? nice(m.date) : '', (m.types || []).join(', ')]
    .filter(Boolean)
    .join(' · ');
export async function mark(m, speaker, date) {
  await api('PUT', `/teams/${state.cur.id}/motion-marks/${speaker}`, { text: m.text, date });
  // Changed here too, so the list shows it at once without loading the motions again
  m.practised = { ...m.practised, [speaker]: date || undefined };
}
