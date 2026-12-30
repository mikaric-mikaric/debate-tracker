# The code

How the code is put together, how to add to it, and how to check it.

The app needs no packages and has no build step: `node server.js` runs what you see. The packages in `package.json` are only tools for checking the code. The server is CommonJS (`require`); the page is plain JavaScript modules (`import`).

- [Where things are](#where-things-are)
- [What happens to a request](#what-happens-to-a-request)
- [The page](#the-page)
- [How to add something](#how-to-add-something): an address, a permission, a table, a tab, an explanation, a text, a style, an origin of motions
- [Rules that the tests check](#rules-that-the-tests-check)
- [Tests](#tests)

## Where things are

Each feature has a folder in `lib/` (server) and one with the same or a similar name in `public/js/` (page). The first lines of every file say what it is for.

| Folder in `lib/` | What |
|---|---|
| `config.js` | Every setting, read once. Nothing else reads the environment |
| `routes.js` | The list of all addresses of the API |
| `errors.js`, `checks.js` | Errors that people see, and checks of what they send. `FIELD` in `checks.js` has the label and longest length of each text people type |
| `http/` | The web server: limits, finding the route, reading what is sent, answers, files from `public/` |
| `db/` | The database: `get`, `all`, `run`, `tx`, and its upgrades |
| `util/` | Small tools that know nothing about the app: days, secrets, a limiter, the log |
| `accounts/` | Signing up and in, sessions, limits on tries, Google, the profile, deleting an account |
| `teams/` | Teams and groups, skills, debates and materials, and `access.js`: **who may see and change what** |
| `speeches/` | Speeches, uploads, the line of recordings that wait for `transcribe.py`, comments, "new" marks, the words the speech model is told to expect |
| `references/` | Reference files and when pupils see them |
| `motions/` | The motion bank, motions from outside it, and Tough motion |
| `calendar/` | The Calendar tab, planned tournaments, and the calendar link for other apps |
| `directory/` | Debate Directory. The work with its large files is in `process/`, which runs as its own process |
| `sharing/` | Sharing outside the team, and visitors' comments |
| `mail/` | Email, and the daily reminders |
| `backups/` | Daily and monthly backups, and the zip that admins download. They are made in `process/`, which runs as its own process |
| `admin/` | The control panel |
| `translations/` | Serbian, one file for each part of the site |

`lib/http/html/` has the pages themselves: `index.html` is what is always on the page (the header, the dialog and the footer; the modules draw the rest in `#view`), and `privacy.html` and `terms.html` are the legal pages, which load only `js/legal.js` of the modules, for their question mark.

| In `public/` | What |
|---|---|
| `js/` | The page's modules, see [The page](#the-page). `js/address.js` turns a place on a team page into its address and back |
| `css/`, `style.css` | The styles, one file for each part of the page. `style.css` lists them in order |
| `rules.js` | Rounds, positions, results, sizes of teams, file types, tabs and other lists. The page and the server both use it |
| `lang.js` | Choosing the language, and making Cyrillic from Latin script. Also used by both |
| `theme.js`, `look.js` | The dark and light theme; the animations, without which the site works the same |

In the main folder: `server.js` starts the app, `app.js` does the same on cPanel, `create-admin.js` and `remind.js` are commands, and `transcribe.py` turns one recording into text. `tools/load-test.js` is the load test.

`.claude/` is for work with Claude Code: `CLAUDE.md` has the rules, `agents/reviewer.md` is the agent that reviews every version before it reaches `main`, and `contracts/` has the template for features that several agents build. The app does not use it.

## What happens to a request

`lib/http/handler.js` does this, in this order:

1. Security headers are set.
2. The route for the address is found, or else a file from `public/` is sent.
3. For everything but `GET`: a check that the request comes from this site and not from another one.
4. Who is asking, and whether that kind of person may use this address (`access`).
5. What they send is read, with a largest size and a time limit.
6. The route's handler runs. What it returns is sent as JSON.

A handler refuses by throwing one of the errors in `lib/errors.js`. Anything else that is thrown is written to the server log, and the person sees "Something went wrong".

A `GET` answer has an `ETag`, a code made from its contents. The page asks for the team every 20 seconds; when nothing changed, the server answers `304 Not Modified` without the contents. Only the person's own browser may keep an answer, and it asks each time whether it may still use it. Errors and the control panel are never kept, and signing out empties what the browser kept.

**Everything runs in one Node process, and the database calls are synchronous.** A slow query or a long loop makes everyone wait. So:

- Do not run one query for each row of a list. Get what the list needs in one query.
- Lists of speeches leave out the transcripts, and lists of files leave out the contents.
- Slow work runs in a process of its own (`lib/backups/process/`, `lib/directory/process/`, `transcribe.py`), one at a time.
- Such a Node process must also end when something else listens in it: LiteSpeed (cPanel) loads code of its own into it, which would keep it open. So it ends itself with `process.exit()`, or calls `process.channel?.unref()`.
- Between a check and the change that depends on it there must be no `await`, or another request can come in between. Put changes that belong together in `tx`.

## The page

`public/js/main.js` finds out who is reading and which page the address asks for (`#team-3`, `#profile`, `#admin`, a shared link), and draws it. `polling.js` keeps it up to date. Folders are the features, and `core/` has what all of them use:

| In `js/core/` | What |
|---|---|
| `state.js` | What the page is showing: who is signed in, the open team, the open tab |
| `api.js` | `api(method, address, data)`: talks to the server, with a time limit |
| `dom.js` | `el('p', { className: 'soft' }, 'Text')` makes a part of the page; `fill` changes a list without redrawing the rows that stayed the same |
| `text.js` | `tr` for translated texts, dates and numbers |
| `dialog.js`, `messages.js` | The one dialog, and the messages at the bottom |
| `page.js` | `act(fn)`: do something, then draw the page again, or show the error |
| `people.js`, `teams.js`, `kept.js` | Names as the reader calls them; adding a thing to several teams; what this browser remembers |

A part of the page imports them from `core.js`: `import { api, el, tr } from '../core.js';`.

When the app starts, `lib/http/join.js` puts all modules into one file, and `lib/http/pages.js` does the same with the styles, so that a first visit downloads two files and not a hundred. The names of the original files are in comments in the joined file, which helps when you look for something in the browser. The files are read when the app starts, so restart it after a change.

The finished files have addresses in `/made/`, and there must never be a folder `public/made/`. Some web servers in front of the app, such as LiteSpeed on cPanel, send what they find in `public/` themselves, without asking the app. So a file in `public/` that the page asks for by its own name has to be complete as it is; anything that the app still changes needs another address (see `make` in `pages.js`). A test checks this.

Important habits:

- **What people typed is only ever set as text**, through `el(…)` or `textContent`. Never use `innerHTML`. The strict Content-Security-Policy is the second line of defence, not the first.
- A module does nothing when it loads, except making constants and attaching handlers to parts of `lib/http/html/index.html`.
- `draw()` runs again after every refresh, every 20 seconds. It should change only what is different, so nobody loses their place or the box they are typing in.
- After an `await`, the reader may have opened something else. Compare `state.seq`, as `main.js` does, before you draw.

## How to add something

### An address of the API

Add it to `routes` in a file of the right folder. A new file also goes into the list in `lib/routes.js`.

```js
{
  method: 'PUT',
  path: '/api/teams/:team/name',      // a part with a colon is a number; :key is a secret from a link
  access: 'user',                     // 'public', 'temp', 'user' or 'admin'
  handle: ({ user, params, data }) => {
    const team = managed(user, params.team);   // 404 outside the team, 403 for its speakers
    run('UPDATE teams SET name = ? WHERE id = ?', FIELD.teamName(data.name), team.id);
    return {};
  },
},
```

`access` only says what kind of person may ask. Whether this person may see or change this thing is for the handler to check, with a function from `lib/teams/access.js`. Check everything that arrives with the functions in `lib/checks.js`. Write errors as whole English sentences in the code, so the tests find them and can say when a translation is missing.

### A permission

All rules about who may do what are functions in `lib/teams/access.js`. Add a function there, and use it in the handlers. Do not compare roles in a handler when the rule is about a certain team, speech or file. Test it both ways: someone who may, and someone who may not. For something that a person may not even know about, the answer is 404, not 403.

### A table or a column

Add a step at the **end** of `UPGRADES` in `lib/db/upgrades.js`. Each step runs once on every database, in order, and the database remembers how many it has had. Never change an old step: it has already run on real sites. Give a column that you search by an index. Add a test to `test/database.test.js` when the step changes data that is already there. Decide what happens to the rows when their person or team is deleted (`ON DELETE CASCADE` or `SET NULL`).

In queries, write one `?` for each value. Never put values into the text of the query.

### A tab on the team page

1. Write `public/js/<name>/<name>.js`, which exports an object with at least `name`, `title()`, `part` and `draw()`. `public/js/team/tabs.js` describes all its functions.
2. Add it to `TABS` in `public/js/team/tabs.js`, and its name to `TABS` in `public/rules.js`, so admins can put it in order. Upload speech and Timer always come first: they are in `FIXED` in `team/tabs.js`, and not in `TABS` of `rules.js`. The team page makes the button, and an empty part with the id `part` that `draw()` fills.
3. Give it `public/css/<name>.css`, and list that in `public/style.css`.

4. Add its explanation, see below.

### An explanation of a part of a page

The question mark in the footer and the tutorial show the steps in `public/js/tour/steps/`. A step has a CSS selector of the part it lights up, a title and one or two sentences; `tour/box.js` describes all it can have. The question mark (`tour/help.js`) shows every step whose part is on the page at that moment, so a new part of a page needs only a step in the right file. The tutorial (`tour/tutorial.js`) has a list of its own for each role. When you rename an id or class, look for it in `tour/` too: a step whose part is gone is left out without an error.

### A text

Write the English text in the code: ``tr`Add a debate` `` or `tr('Add a debate')` in the page, and as a plain sentence in errors on the server. `phrase('…')` marks a text that is translated later, for example one in a list. Values go in as `{0}`, or as `${…}` in the first form. Then add the Serbian to the right file in `lib/translations/sr/`, in Latin script; Cyrillic is made from it. `npm test` lists every text without a translation. Names, motions and everything that people type are never translated.

### An origin of motions

`public/js/motions/origins.js` describes what an origin has to have. Write one like `directory.js` in that folder, and add it to the list.

### A setting

Add it to `lib/config.js`, there also to the list `OF_THE_SITE` or `OF_THE_SERVER` for backups, and to the table in [hosting.md](hosting.md#settings-environment-variables). For Docker, also add it to `docker-compose.yml`.

## Rules that the tests check

`test/structure.test.js` fails when one of these is broken, and says where:

- No two files need each other, also not in a circle through others. If two do, move what they share into a third file.
- `public/js/core/` needs nothing outside itself, and `lib/util/` nothing outside itself.
- No file is longer than 400 lines, except lists that only grow (translations, database upgrades).
- Every file in `public/js/` and `public/css/` is used.
- Every colour that a style uses is defined, either for the whole site in `css/base.css` or in the same file.

`lib/http/join.js` knows only these ways to import and export, each on a line of its own. With any other, the app does not start, and the message names the file:

```js
import { a, b as c } from './file.js';
import './file.js';
export * from './file.js';
export const a = …;
export const { a, b } = …;
export function a() { … }       // also async
```

Styles are joined in the order that `style.css` lists them. Where two rules are equally specific, the later one wins.

## Tests

`npm test` needs no packages and takes about 20 seconds. Each file in `test/` starts the real server with a temporary database and talks to it over HTTP, as a browser would. Other sites (Google, a mail server, Debate Directory) and the speech model are replaced by small stand-ins, so nothing leaves the computer. `test/helpers.js` has what they share, with an example at the top:

```js
const { sharedSite, ok, no } = require('./helpers');
const site = sharedSite();

test('only the coach adds a debate', async () => {
  const coach = await site.signUp('ana', 'coach'),
    speaker = await site.signUp('ben', 'speaker');
  const { id } = await ok(coach('POST', '/teams', { name: 'A', emails: ['ben@x.org'] }));
  await no(speaker('POST', '/items', { kind: 'debate', motion: 'THW …', teams: [id] }), 403);
});
```

One file: `node --test test/calendar.test.js`. One test: `node --test --test-name-pattern "part of a file" test/references.test.js`.

The other checks use tools that `npm ci` puts in `node_modules`:

| Command | What it does |
|---|---|
| `npm run lint` | ESLint looks for mistakes, and Prettier checks that the code is laid out the same way everywhere |
| `npm run format` | Lays out the code with Prettier and fixes what ESLint can. Run it before you commit |
| `npm run coverage` | `npm test`, and how much of the server code the tests run. It fails below 85% of branches or 95% of lines |
| `npm run test:browser` | Opens the site in Chromium and goes through the main tasks: sign-in, a team, a debate, a speech, a comment, the calendar, the admin's first sign-in, the tutorial and the question mark. The first time, run `npx playwright install chromium` |
| `npm run load-test` | Fills a temporary database with 10,000 people and measures response times with 100 users at once. `node tools/load-test.js 2000 50 10` uses 2,000 people, 50 at once, for 10 seconds |

GitHub runs these on every push and pull request (see `.github/workflows/ci.yml`): lint, `npm test` on Node.js 22.13, the newest 22 and 24, coverage, the browser tests, and the Docker image. In the image, it checks that the app starts and that the speech model transcribes a short spoken sentence. The results are in the repository's **Actions** tab, and as a tick or a cross next to each commit. Each week, Dependabot opens pull requests for newer versions of the tools, the speech packages, the Docker image and the GitHub actions (see `.github/dependabot.yml`).
