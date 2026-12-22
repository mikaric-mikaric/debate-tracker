// The control panel (#admin), for admins: all teams, the skills that new teams start with, the order of the tabs, and all people
import { $, api, el, tr } from '../core.js';
import { peopleSection } from './people.js';
import { skillsSection } from './skills.js';
import { tabsSection } from './tabs.js';
import { teamsSection } from './teams.js';

export const loadAdmin = () => api('GET', '/admin'); // { users, teams, skills, tabs }

export function adminView({ users, teams, skills, tabs }) {
  $('view').replaceChildren(
    el(
      'main',
      { className: 'in panel' },
      el('h1', { textContent: tr`Control panel` }),
      teamsSection(teams, users),
      skillsSection(skills),
      tabsSection(tabs),
      peopleSection(users),
    ),
  );
}
