// Tough motion: a motion of a type where the reader scores below expectation on Debate Directory; for a coach, where the
// team does. The button is there for everyone. It works once there is such a type, and its tooltip says why not yet.
import { $, api, state, tr } from '../core.js';

let weak = null; // { types, categories, why }; why is '' when it works, 'none' without a record, 'strong' without weak types
export const forgetWeak = () => (weak = null);
export const weakTypes = () => (weak?.why === '' ? weak : null);

export async function loadWeak() {
  const team = state.cur.id;
  try {
    const answer = await api('GET', `/teams/${team}/weak-types`);
    if (team !== state.cur?.id) return;
    weak = answer;
    drawTough();
  } catch {} // the button keeps saying that it is looking
}
export function drawTough() {
  const button = $('m-tough');
  if (!button) return;
  const text = tip(),
    off = !weakTypes();
  button.title = button.ariaDescription = text;
  button.ariaDisabled = String(off); // it can still have the focus, so the reason can be read
  button.classList.toggle('off', off);
}
function tip() {
  const coach = state.cur.manage;
  if (!weak) return tr`Looking up your Debate Directory record…`;
  if (weak.why === 'none')
    return coach
      ? tr`Not available: no pupil in this team has a Debate Directory record with enough rounds per motion type. It gives a motion of a type the team scores below expectation in.`
      : tr`Not available: it needs your Debate Directory record (see Competition record), with at least 5 rounds in a motion type. It gives a motion of a type you score below expectation in.`;
  if (weak.why === 'strong')
    return coach
      ? tr`Not available: on Debate Directory, the team scores at or above expectation in every motion type.`
      : tr`Not available: on Debate Directory, you score at or above expectation in every motion type.`;
  const types = weak.types.join(', ');
  return coach
    ? tr`A motion of a type where the team's pupils score below expectation on Debate Directory, on average: ${types}. It picks from the motions shown.`
    : tr`A motion of a type where you score below expectation on Debate Directory: ${types}. It picks from the motions shown.`;
}
