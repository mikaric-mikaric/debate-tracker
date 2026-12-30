// What both forms that upload a recording need: the file and language fields, checking the file, and sending it
import { $, api, dialog, el, field, kept, select, tr } from '../core.js';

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

const languages = () => [['', tr`Detect automatically`], ...LANGUAGES.map(code => [code, languageName(code)])];
export const languageField = id => {
  const list = select({ id }, languages(), kept.get(LANGUAGE) || '');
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
// A recording for a speech that was saved without one. The speech stays if the recording does not arrive.
export function addRecording(s, after) {
  dialog(
    tr`Add recording`,
    [
      ['file', '', () => fileField('f-file')],
      ['language', tr`Language spoken`, languages(), kept.get(LANGUAGE) || ''],
    ],
    async (v, wanted) => {
      const file = chosenFile('f-file');
      kept.set(LANGUAGE, v.language);
      await put(`/speeches/${s.id}/audio?language=${encodeURIComponent(v.language)}`, file, percent => {
        // After Cancel, the button may belong to another dialog, such as Delete
        if (wanted()) $('save').textContent = uploading(percent);
      });
      await after();
    },
    { button: tr`Upload` },
  );
}
export const uploading = percent => (percent < 100 ? tr`Uploading… ${percent}%` : tr`Uploading…`);
async function put(address, file, progress) {
  try {
    await api('PUT', address, file, progress);
  } catch (e) {
    if (e.status === 413) throw new Error(tr`The server refused this file because it is too large.`);
    throw e.status ? e : new Error(tr`The upload was interrupted. Try again.`);
  }
}
// The second step of an upload, after the speech was made at that address
export async function sendRecording(address, file, progress) {
  try {
    await put(address + '/audio', file, progress);
  } catch (e) {
    api('DELETE', address).catch(() => {}); // a speech without its recording would wait for ever
    throw e;
  }
}
