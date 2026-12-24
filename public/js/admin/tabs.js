// The order of the tabs on every team page, on the control panel
import { api, el, state, tr } from '../core.js';
import { tabTitle } from '../team/tabs.js';
import { cell, moveArrows, section, table } from './parts.js';

// tabs: their names (public/rules.js), in the order that is set now
export function tabsSection(tabs) {
  const move = i => async by => {
    const list = [...tabs];
    [list[i], list[i + by]] = [list[i + by], list[i]];
    state.config.tabs = (await api('PUT', '/admin/tabs', { tabs: list })).tabs;
  };
  return section(
    tr`Tab order`,
    null,
    el('p', {
      className: 'soft',
      textContent: tr`The order of the tabs on every team and group page, for everyone. Upload speech and Timer always come first.`,
    }),
    table(
      [tr`Tab`, ''],
      tabs.map((name, i) => [
        cell('', tabTitle(name)),
        cell('', ...moveArrows('tab', name, tabTitle(name), i, tabs.length, move(i))),
      ]),
    ),
  );
}
