// Motions of tournaments on Debate Directory. The server keeps the list; the page gets it a part at a time.
import { api, redraw, state, toast, tr } from '../core.js';
import { about, mark, withId } from './outside.js';
import { view } from './view.js';

const EMPTY = { state: '', types: [], total: 0, motions: [] };
let loaded = EMPTY, // state is 'ready', 'pending' (being downloaded), 'failed' or 'off'
  asked = 0; // counts the questions, so that a slow answer never replaces a newer one

async function load(more) {
  const team = state.cur.id,
    mine = ++asked,
    offset = more ? loaded.motions.length : 0;
  try {
    const answer = await api(
      'GET',
      `/teams/${team}/dd-motions?` + new URLSearchParams({ q: view.search, type: view.type, offset }),
    );
    if (mine !== asked || team !== state.cur?.id) return; // a newer search, or another team, came first
    const motions = answer.motions.map(withId);
    loaded = { ...answer, motions: more ? [...loaded.motions, ...motions] : motions };
    if (answer.state === 'pending') setTimeout(() => showing() && load(), 5000);
  } catch (e) {
    toast(e.message);
  }
  if (showing()) redraw();
}
const showing = () => state.cur && state.tab === 'motions' && view.origin === 'dd';

export const directory = {
  title: () => tr`Debate Directory`,
  intro: () =>
    tr`Motions from tournaments on Debate Directory, newest first. The list is downloaded again about once a week.`,
  filters: () => [
    {
      id: 'm-type',
      key: 'type',
      name: tr`Motion type`,
      all: tr`All motion types`,
      choices: loaded.types.map(type => [type, type]),
    },
  ],
  forget: () => (loaded = EMPTY),
  load,
  asks: true, // the server filters, so every choice asks it again
  list: () => ({
    motions: loaded.motions,
    total: loaded.total,
    of: null,
    more: loaded.motions.length < loaded.total,
  }),
  empty: () =>
    loaded.state === 'off'
      ? tr`Debate Directory is turned off on this site.`
      : loaded.state === 'failed'
        ? tr`Debate Directory's motions could not be downloaded. Try again later.`
        : tr`Downloading Debate Directory's motions. The first time takes up to a minute.`,
  isReady: () => loaded.state === 'ready',
  about,
  mark,
  async pick(weak, shown) {
    const q = new URLSearchParams({
      q: view.search,
      type: view.type,
      not: shown?.key || '',
      tough: weak ? '1' : '',
    });
    const { motion } = await api('GET', `/teams/${state.cur.id}/dd-motions/pick?${q}`);
    return motion && withId(motion);
  },
};
