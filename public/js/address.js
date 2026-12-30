// The address of a team page: #team-5/speeches/12 is team 5, its Speeches tab, and speech 12 there. Back, Reload and
// copied links come to the same place, and the site opens where it was left.
import { kept } from './core.js';

const TEAM = /^#team-(\d+)(?:\/([a-z]+)(?:\/(.+))?)?$/;
// { team, tab, rest }, or null when the address is not one of a team
export function readAddress(address = location.hash) {
  const [, team, tab, rest] = TEAM.exec(address) || [];
  return team ? { team: Number(team), tab, rest } : null;
}
export const teamAddress = (team, tab, rest) => '#team-' + [team, tab, tab && rest].filter(Boolean).join('/');
// push: a new step for Back. The address is also kept, for the next time the site is opened without one.
export function setAddress(address, push = false) {
  if (address !== location.hash) history[push ? 'pushState' : 'replaceState'](null, '', address);
  if (address === '#admin' || readAddress(address)) kept.set('last', address);
}
// Where the site was left
export const lastAddress = () => kept.get('last') || '';
