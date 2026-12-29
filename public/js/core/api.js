// Talking to the server: api for data (JSON), getText for the text of a file. Both give the answer, or throw an Error
// with a message for the reader. They stop waiting after a while, so a lost connection never leaves the page stuck.
import { state } from './state.js';
import { tr } from './text.js';

const PATIENCE = 30; // seconds to wait for data
const SLOWEST = 5000; // letters a second: a long text that is sent gets this much extra time, also on a slow connection
const FILE_PATIENCE = 300; // and for a file of up to 20 MB on a slow connection
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// One request. seconds: how long to wait for the whole answer; 0 for as long as it takes.
async function send(url, options, seconds) {
  try {
    return await fetch(url, { ...options, signal: seconds ? AbortSignal.timeout(seconds * 1000) : null });
  } catch (e) {
    const late = e.name === 'TimeoutError';
    throw Object.assign(
      new Error(
        late
          ? tr`The request took too long. Try again.`
          : tr`Could not reach the server. Check your connection and try again.`,
      ),
      { late },
    );
  }
}
// Reading changes nothing on the server, so it may be tried again: once, when the connection broke or the server is busy
// or just starting. The random wait keeps everyone's page from asking again at the same moment.
async function read(url, seconds) {
  const again = async () => {
    await pause(500 + Math.random() * 1500);
    return send(url, {}, seconds);
  };
  let answer;
  try {
    answer = await send(url, {}, seconds);
  } catch (e) {
    if (e.late) throw e;
    return again();
  }
  return [502, 503, 504].includes(answer.status) ? again() : answer;
}
const failure = async answer => {
  const { error } = await answer.json().catch(() => ({}));
  return Object.assign(new Error(Lang.error(error || tr`Something went wrong.`)), { status: answer.status });
};

// A file sent with how far it is: fetch cannot tell that. Gives the answer as fetch does.
const sendWatched = (url, method, file, progress) =>
  new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(method, url);
    request.setRequestHeader('Content-Type', 'application/octet-stream');
    request.upload.onprogress = e => e.lengthComputable && progress(Math.floor((e.loaded / e.total) * 100));
    request.onload = () => resolve(new Response(request.responseText, { status: request.status }));
    request.onerror = request.onabort = () =>
      reject(new Error(tr`Could not reach the server. Check your connection and try again.`));
    request.send(file);
  });

// data is an object, or a file (a recording, a reference file), which goes as it is and may take as long as it needs
// progress, for a file: called with how much of it has been sent, from 0 to 100.
export async function api(method, url, data, progress) {
  const file = data instanceof Blob,
    body = file ? data : JSON.stringify(data || {});
  const answer =
    method === 'GET'
      ? await read('/api' + url, PATIENCE)
      : file && progress
        ? await sendWatched('/api' + url, method, data, progress)
        : await send(
            '/api' + url,
            {
              method,
              headers: { 'Content-Type': file ? 'application/octet-stream' : 'application/json' },
              body,
            },
            file ? 0 : PATIENCE + body.length / SLOWEST,
          );
  if (answer.ok)
    try {
      return await answer.json();
    } catch {
      throw new Error(tr`Could not reach the server. Check your connection and try again.`); // it broke off halfway
    }
  // The session ended, or an admin signed this person out. account/signin.js shows the sign-in page.
  if (answer.status === 401 && state.me) document.dispatchEvent(new CustomEvent('signed-out'));
  throw await failure(answer);
}
// The text of a Markdown or text file, for reading it on the page
export async function getText(url) {
  const answer = await read(url, FILE_PATIENCE);
  if (!answer.ok) throw await failure(answer);
  return answer.text();
}
