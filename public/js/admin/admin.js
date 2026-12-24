// The control panel (#admin), for admins: all teams, the skills that new teams start with, the order of the tabs, all people,
// the speeches of guests and the backup
import { $, api, el, tr } from '../core.js';
import { backupSection } from './backup.js';
import { guestSpeechesSection } from './guest-speeches.js';
import { peopleSection } from './people.js';
import { skillsSection } from './skills.js';
import { tabsSection } from './tabs.js';
import { teamsSection } from './teams.js';

// { users, teams, skills, tabs, guests }
export async function loadAdmin() {
  const [panel, guests] = await Promise.all([api('GET', '/admin'), api('GET', '/admin/guest-speeches')]);
  return { ...panel, guests };
}

export function adminView({ users, teams, skills, tabs, guests }) {
  $('view').replaceChildren(
    el(
      'main',
      { className: 'in panel' },
      el('h1', { textContent: tr`Control panel` }),
      teamsSection(teams, users),
      skillsSection(skills),
      tabsSection(tabs),
      peopleSection(users),
      guestSpeechesSection(guests),
      backupSection(),
    ),
  );
}
