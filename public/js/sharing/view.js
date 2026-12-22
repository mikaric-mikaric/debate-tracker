// The pages that open from a shared link (#shared/speech/… and #shared/library/…), for anyone or for people signed in
import { api, state, tr } from '../core.js';
import { problem } from './frame.js';
import { libraryPage } from './library.js';
import { speechPage } from './speech.js';

export const sharedAddress = () => /^#shared\/(speech|library)\/([\w-]+)$/.exec(location.hash);

export async function sharedView(address = sharedAddress()) {
  const [, kind, key] = address,
    speech = kind === 'speech',
    mine = ++state.seq;
  state.again = () => sharedView(address);
  try {
    const shared = await api('GET', `/public/${speech ? 'speeches' : 'library'}/${key}`);
    if (mine !== state.seq) return;
    if (speech) speechPage(key, shared, () => sharedView());
    else libraryPage(key, shared);
  } catch (e) {
    if (mine === state.seq) problem(speech ? tr`Shared speech` : tr`Shared materials`, e);
  }
}
