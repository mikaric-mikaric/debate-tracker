// The control panel (#admin), for admins: all teams, the skills that new teams start with, the order of the tabs, all people,
// the speeches of guests and the backup
import { $, api, el, tr } from '../core.js';
import { backupSection } from './backup.js';
import { guestSpeechesSection } from './guest-speeches.js';
import { peopleSection } from './people.js';
import { sectionsSection } from './sections.js';
import { skillsSection } from './skills.js';
import { tabsSection } from './tabs.js';
import { teamsSection } from './teams.js';

// { users, teams, skills, tabs, sections, guests }
export async function loadAdmin() {
  const [panel, guests] = await Promise.all([api('GET', '/admin'), api('GET', '/admin/guest-speeches')]);
  return { ...panel, guests };
}

// With an id, by which the explanation of the page finds it (tour/steps/account.js)
const part = (name, section) => Object.assign(section, { id: 'ad-' + name });

export function adminView({ users, teams, skills, tabs, sections, guests }) {
  $('view').replaceChildren(
    el(
      'main',
      { className: 'in panel' },
      el('h1', { textContent: tr`Control panel` }),
      part('teams', teamsSection(teams, users)),
      part('skills', skillsSection(skills)),
      part('tabs', tabsSection(tabs)),
      part('sections', sectionsSection(sections)),
      part('people', peopleSection(users)),
      part('guests', guestSpeechesSection(guests)),
      part('backup', backupSection()),
    ),
  );
}
