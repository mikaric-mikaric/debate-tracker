// Motions of the reader's own speeches; for the coach and admins, those of the team's speeches
import { api, redraw, state, toast, tr } from '../core.js';
import { about, mark, withId } from './outside.js';
import { anyOf, matches, view } from './view.js';
import { shownTournament } from '../speeches/names.js';

let loaded = null;
const chosen = () =>
  (loaded || []).filter(
    m => (!view.type || m.types.includes(view.type)) && matches(m.text, shownTournament(m.tournament)),
  );

export const speeches = {
  title: () => (state.cur.manage ? tr`Team speeches` : tr`My speeches`),
  intro: () =>
    state.cur.manage ? tr`Motions from the speeches of this team's pupils.` : tr`Motions from your own speeches.`,
  filters: () => [
    {
      id: 'm-type',
      key: 'type',
      name: tr`Motion type`,
      all: tr`All motion types`,
      choices: [...new Set((loaded || []).flatMap(m => m.types))].sort().map(type => [type, type]),
    },
  ],
  forget: () => (loaded = null),
  async load() {
    const team = state.cur.id;
    try {
      const { motions } = await api('GET', `/teams/${team}/speech-motions`);
      if (team !== state.cur?.id) return;
      loaded = motions.map(withId);
      redraw();
    } catch (e) {
      toast(e.message);
    }
  },
  list() {
    const list = chosen();
    return {
      motions: list.slice(0, view.limit),
      total: list.length,
      of: loaded?.length || 0,
      more: list.length > view.limit,
    };
  },
  empty: () =>
    !loaded
      ? tr`Loading…`
      : state.cur.manage
        ? tr`No speech in this team has a motion yet.`
        : tr`None of your speeches has a motion yet. Add it in the speech's details.`,
  about,
  mark,
  pick: (weak, shown) => {
    const list = weak ? chosen().filter(m => m.types.some(type => weak.types.includes(type))) : chosen();
    return anyOf(list, shown);
  },
};
