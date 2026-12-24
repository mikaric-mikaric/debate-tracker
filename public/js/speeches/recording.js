// What both forms that upload a recording need: the file and language fields, checking the file, and sending it
import { $, api, el, field, kept, select, tr } from '../core.js';

const { LANGUAGES, MAX_UPLOAD_MB } = Rules;
const LANGUAGE = 'speech-language'; // the language chosen last time, kept in this browser

const languageName = code => {
  try {
    return new Intl.DisplayNames([Lang.locale()], { type: 'language' }).of(code);
  } catch {
    return code;
  }
};

export const fileField = id =>
  field(tr`Recording (audio or video, one speech)`, el('input', { id, type: 'file', accept: 'audio/*,video/*' }));

export const languageField = id => {
  const languages = [['', tr`Detect automatically`], ...LANGUAGES.map(code => [code, languageName(code)])],
    list = select({ id }, languages, kept.get(LANGUAGE) || '');
  list.onchange = () => kept.set(LANGUAGE, list.value);
  return field(tr`Language spoken`, list);
};

// The recording chosen in that box. Throws what is wrong with it.
export function chosenFile(id) {
  const file = $(id).files[0];
  if (!file) throw new Error(tr`Choose a recording.`);
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024)
    throw new Error(tr`This file is larger than 200 MB. Use an audio file instead of a video.`);
  return file;
}
// The second step of an upload, after the speech was made at that address
export async function sendRecording(address, file) {
  try {
    await api('PUT', address + '/audio', file);
  } catch (e) {
    api('DELETE', address).catch(() => {}); // a speech without its recording would wait for ever
    if (e.status === 413) throw new Error(tr`The server refused this file because it is too large.`);
    throw e.status ? e : new Error(tr`The upload was interrupted. Try again.`);
  }
}
