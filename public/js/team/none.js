// The page of people who are in no team yet: what to do to get one
import { $, el, state, tr } from '../core.js';
import { editTeam } from './edit.js';

export function noTeamPage() {
  const coach = state.me.role === 'coach';
  $('view').replaceChildren(
    el(
      'div',
      { className: 'in', id: 'no-team' },
      el('h1', { textContent: tr`No team yet` }),
      el('p', {
        className: 'empty',
        textContent: coach
          ? tr`Ask your pupils to create speaker accounts. Then create a team (1 to 5 speakers) or a group (5 to 30 students) with their email addresses.`
          : tr`Give your coach the email you signed up with: ${state.me.email}. Your team shows up here once they add you.`,
      }),
      coach
        ? el('button', {
            className: 'main',
            id: 'first-team',
            textContent: tr`Create team or group`,
            onclick: () => editTeam(),
          })
        : null,
    ),
  );
}
