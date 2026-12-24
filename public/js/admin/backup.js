// The section Backup of the control panel, with Download backup. The server needs a while to make the file. Meanwhile the page says how far it
// is, and when it is ready the download starts by itself.
import { $, api, el, tr } from '../core.js';
import { sizeOf } from '../references/files.js';
import { section } from './parts.js';

const FILE = '/api/admin/backup/file',
  OFTEN = 1500, // milliseconds between two looks at how far it is
  STAYS = 14 * 60e3, // a little less than the server keeps the file after its last use
  FAILURES = 5; // so many looks in a row may fail, such as on a phone that changes its network
let now = { state: 'none' }; // what the server said last; it stays when an admin looks at another page meanwhile

const making = () => now.state === 'making';

export const backupSection = () =>
  section(
    tr`Backup`,
    null,
    el('p', {
      className: 'soft',
      textContent: tr`The database is copied on this server every day. Download a backup now and then and keep it somewhere else, in case the server is lost.`,
    }),
    el('p', {
      className: 'soft',
      textContent: tr`With the backup and the app's code, the site can be set up again. It holds all accounts and transcripts, and the passwords for email and Google sign-in, so keep it private.`,
    }),
    el(
      'p',
      {},
      el('button', { className: 'mini', id: 'backup', textContent: name(), ariaDisabled: making(), onclick: start }),
      el('span', { id: 'backup-state', role: 'status' }, ...news()),
    ),
  );
const name = () => (making() ? tr`Preparing the backup: ${now.progress}%` : tr`Download backup`);
function news() {
  if (now.state === 'failed') return [el('span', { className: 'bad', textContent: now.error })];
  if (now.state !== 'ready') return [];
  return [
    tr`The backup is ready (${sizeOf(now.size)}). If the download does not start by itself:` + ' ',
    el('a', { className: 'mini', id: 'backup-file', href: FILE, download: '', textContent: tr`Save the file` }),
  ];
}
function show(answer) {
  const changed = answer.state !== now.state;
  now = answer;
  if (!$('backup')) return; // another page is open
  Object.assign($('backup'), { textContent: name(), ariaDisabled: making() });
  if (changed) $('backup-state').replaceChildren(...news()); // only then, because it is read out
}
const failed = error => show({ state: 'failed', error });

async function start() {
  if (making()) return;
  show({ state: 'making', progress: 0 });
  try {
    follow(await api('POST', '/admin/backup'));
  } catch (e) {
    failed(e.message);
  }
}
function follow(answer) {
  if (answer.state === 'none') return failed(tr`The app was restarted before the backup was ready. Try again.`);
  if (answer.state === 'failed') return failed(Lang.error(answer.error));
  show(answer);
  if (making()) return void setTimeout(look, OFTEN);
  el('a', { href: FILE, download: '' }).click();
  setTimeout(() => now === answer && show({ state: 'none' }), STAYS);
}
async function look(failures = 0) {
  let answer;
  try {
    answer = await api('GET', '/admin/backup');
  } catch (e) {
    if (e.status || failures >= FAILURES) return failed(e.message); // with a status, the server refused
    return void setTimeout(() => look(failures + 1), OFTEN);
  }
  follow(answer);
}
