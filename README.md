# Debate tracker

A website for debate teams. It needs Node.js 22.13 or newer. Speech transcription is optional and also needs Python. Data is kept in one SQLite file, `data/tracker.db`.

## Roles

| | Speaker | Coach | Admin |
|---|---|---|---|
| See the team: coach, both speakers, skills, debates, materials | Own teams | Own teams | All teams |
| Tick debates and materials | Own boxes | Both speakers' boxes | Anyone's |
| Set skill levels and notes | Own | No | Anyone's |
| Read speeches | Own and current partners' | Current pupils' | Everyone's |
| Upload speeches, change their tournament details | Own | Current pupils' | Everyone's |
| Write the self-study note / the coach feedback | Self-study note, own | Coach feedback, current pupils' | Both, everyone's |
| Correct a transcript, delete a speech | Own | No | Everyone's |
| Comment on paragraphs of a speech | Speeches they can read | Speeches they can read | All |
| Add, edit, delete skills, debates, materials | No | Own teams | All teams |
| Create teams, replace speakers, delete teams | No | Own teams | All teams |
| Add planned tournaments to the calendar | Own, and optionally the partner's | Current pupils' | Everyone's |
| Change or delete a planned tournament | Own | Current pupils' | Everyone's |
| Set the default skills for new teams | No | No | Yes |
| Manage accounts | No | No | Yes |

Each team has one coach and two speakers. A coach can have many teams, and a speaker can be in many teams. Progress and skill levels are separate in each team. An admin can also be a team's coach.

New teams start with the **default skills**, which an admin sets in the control panel and can put in order. Each team gets its own copy: its coach can change or delete those skills, and later changes to the default list do not change teams that already exist. The list is empty until an admin fills it.

Skill levels go from 1 to 10. When version 1.16 starts for the first time, levels from 1 to 5 are doubled (3 becomes 6).

## Your profile

Click your name at the top of the page to open your profile. There you can:

- change your name (your competition record is then looked up again under the new name);
- change your password. If you signed up with Google, you can set a first password here, so you can also sign in with your email;
- connect or disconnect Google. Only the Google account with the same email as your account can be connected, and you need a password before you disconnect it;
- turn email reminders on or off (speakers, when the site can send email);
- add your calendar to Google Calendar (speakers and coaches). **Connect Google Calendar** makes a private link, and **Add to Google Calendar** subscribes to it. Other calendar apps (Apple, Outlook) can use the same link. It lists what is still ahead:
  - for a speaker: due dates they have not ticked off, and their own planned tournaments;
  - for a coach: their teams' due dates that not both speakers have ticked off, and both speakers' planned tournaments (a tournament both planned is shown once).

  Google Calendar reads the link by itself, usually every few hours, so changes show up there later. Anyone with the link can read these events. **Turn off the calendar link** stops it; connecting again makes a new link. An admin's **Reset password** turns it off too. The link is `/cal/<secret>.ics`; Google can only read it if the site is reachable on the internet.

## Calendar

Each team page has a **Calendar** tab. Everyone in the team sees the same calendar. It shows two months side by side; the third column has the arrows, month and year to move to other months, the legend, and the list of what is on the day you click. On phones the three are stacked.

- **Tournaments**, by colour: recorded speeches and a Debate Directory entry (green), recorded speeches only (orange), Debate Directory only (blue), or planned (outline). A tournament from recorded speeches and one from Debate Directory are counted as the same when the speeches are dated on its first day or up to 3 days later. A tournament is shown on its first day.
- **Planned tournaments** are added with **Add planned tournament**: a name, a first day and an optional last day (31 days at most). A speaker adds them for themselves; the box **Also add it to my partner's calendar** is ticked at first and adds the same tournament for the other speaker. Coaches and admins choose the speaker. Once a recorded or Debate Directory tournament falls within a plan's days (or within 3 days of its first day), the plan is no longer shown.
- **Practice speeches** (no tournament) on the day they were uploaded, **due dates** of debates and materials, the days they were **completed**, and **skill level changes**. Level changes are saved from version 1.16 on; earlier ones are not known.
- The legend's boxes hide or show each kind, and the tabs above it show both speakers or only one.

Speeches belong to the speaker, not to a team. When a speaker moves to another team, their new partner and new coach see all their earlier speeches, and the old ones no longer do. Deleting a team keeps its speakers' speeches.

## Accounts

Anyone who can open the site can sign up with a name, email and password, as a speaker or a coach. Nobody can sign up as an admin. A coach then creates a team by entering the email addresses of two speakers who already have accounts. Speakers do not have to accept.

Without email (see below), the app cannot check that an address belongs to the person who signs up, so coaches should confirm addresses with their pupils. An admin then resets forgotten passwords in the control panel.

## Run it with Node

```
node create-admin.js you@example.com "Your Name"
node server.js
```

The first command prints a temporary password. Open http://localhost:3000, sign in, and choose your own password. People can then sign up themselves. You can also add people and create teams in the control panel. Each person you add gets a temporary password that is shown to you once.

To keep it running on a Linux server, put this folder in `/opt/debate-tracker` and run:

```
sudo useradd --system --home /opt/debate-tracker debate
sudo mkdir -p /opt/debate-tracker/data /opt/debate-tracker/backups
sudo chown debate: /opt/debate-tracker/data /opt/debate-tracker/backups
sudo cp /opt/debate-tracker/debate-tracker.service /etc/systemd/system/
sudo systemctl enable --now debate-tracker
cd /opt/debate-tracker && sudo -u debate node create-admin.js you@example.com "Your Name"
```

If `which node` does not print `/usr/bin/node`, change that path in the service file.

## Or run it with Docker

```
docker compose up -d --build
docker compose exec app node create-admin.js you@example.com "Your Name"
```

## Or run it with cPanel

You need **Setup Node.js App** or **Application Manager** in cPanel, with Node.js 22.13 or newer.

1. Create a subdomain, for example `debate.example.com`. The app needs a whole domain or subdomain. A folder such as `example.com/debate` does not work.
2. Put this folder in your home folder, for example `/home/you/debate-tracker`. Do not put it in `public_html`, because visitors could then download the database.
3. Register it: application root `debate-tracker`, address `debate.example.com`, startup file `app.js`, mode Production.
4. Add these environment variables: `BASE_URL` with your `https://` address, `ADMIN_EMAIL`, `ADMIN_PASSWORD` with a temporary password of at least 10 characters, and `TRUST_PROXY` with `1`. Without `TRUST_PROXY`, the app cannot tell visitors apart, so wrong passwords from one visitor block that account for everyone. On a small hosting plan, also set `TRANSCRIBE` and `DIRECTORY` to `off`.
5. Restart the app, open the address, and sign in. You choose your own password. Then remove `ADMIN_PASSWORD`.

If you change the files or settings later, restart the app.

The app needs no packages to run, so you can skip "Run NPM Install". The packages in `package.json` are only tools for checking the code. The host stops the app when nobody uses it and starts it again on the next visit. A transcription that is interrupted by this starts again from the beginning, so keep the page open until it is done.

## Put it on your domain with HTTPS

Use HTTPS, because people send passwords. The app listens only on the server itself, so a web server has to pass visitors to it. Caddy gets the certificate for you. Put this in `/etc/caddy/Caddyfile`, with your domain:

```
debate.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

With nginx, use this inside a server block that already has HTTPS:

```
location / {
    client_max_body_size 200m;
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

If another service such as Cloudflare passes visitors on to your web server, there are two in front of the app. Set `TRUST_PROXY=2`, or everyone counts as one visitor and a few wrong passwords can block sign-in for all. With Caddy, also add Cloudflare's addresses to `trusted_proxies`, because it drops the visitor's address otherwise. Let only that service reach your web server, for example with a firewall. Visitors who go around it could make up their address.

## Settings (environment variables)

| Name | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port |
| `HOST` | `127.0.0.1` | Address to listen on |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | none | Creates the first admin when the app starts, if there is none. For hosts without a terminal |
| `DATA_DIR` | `./data` | Folder for the database |
| `BACKUP_DIR` | `./backups` | Folder for the backups |
| `BACKUP` | `on` | Set to `off` to turn off the daily and monthly backups |
| `BASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | none | Google sign-in, see below. These can also go in a `.env` file |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | off, port `465` | Email, see below. Port 587 works too |
| `SMTP_MAX_PER_HOUR` | `200` | The most emails the app sends in an hour. Reminders can use three quarters of it, so password resets always have room. Lower it if your host allows fewer |
| `SITE_OWNER`, `CONTACT_EMAIL` | none | Who runs the site and where people can reach them. Shown in the privacy policy and terms, see below |
| `TZ` | the server's | Time zone for reminders, for example `Europe/Zagreb` |
| `TRANSCRIBE` | `on` | Set to `off` to turn off speech transcription |
| `TRANSCRIBE_MODEL` | `small` | See Speech transcription below |
| `TRANSCRIBE_MAX_MINUTES` | `30` | The longest recording people can upload |
| `DIRECTORY` | `on` | Set to `off` to hide competition records |
| `TRUST_PROXY` | off | How many web servers are in front of the app. Set to `1` on cPanel and behind Caddy or nginx, so the limit on wrong passwords uses each visitor's address. The service file and Docker set it. Leave it off if visitors reach the app directly |

## Privacy policy and terms

The site has a privacy policy at `/privacy` and terms of service at `/terms`, linked in the footer of every page, including the sign-in page. Anyone can read them without an account or JavaScript. Put these in `.env` so the pages name you:

```
SITE_OWNER='Your Name'
CONTACT_EMAIL=you@example.com
```

The pages describe only the features this site has turned on (Google sign-in, email, speech transcription, competition records). The text is in `public/privacy.html` and `public/terms.html`, in English and in Serbian Latin script. The Cyrillic version is made from the Latin one when the app starts, so edit only the Latin text. Words in `[[double brackets]]` stay in Latin script. Each page shows the language that the visitor chose; without JavaScript, it shows English. Parts between `<!--if google-->` and `<!--end-->` show only when that feature is on. Change the date at the top when you change the text. The text is a starting point, not legal advice.

## Sign in with Google (optional)

The "Continue with Google" button shows up once you do this:

1. Open https://console.cloud.google.com and create a project.
2. Open **Google Auth Platform** and fill in the app name and contact email. For the audience, choose **External**.
3. Open **Clients**, click **Create client**, and choose **Web application**.
4. Under **Authorized redirect URIs**, add your address followed by `/auth/google/callback`, for example `https://debate.example.com/auth/google/callback`. It must match exactly. To try it on your own computer, also add `http://localhost:3000/auth/google/callback`.
5. Copy `.env.example` to `.env`, and fill in the client ID, the client secret and your address in `BASE_URL`. For your own computer, `BASE_URL` is `http://localhost:3000`.
6. Make the file private. With the Linux service: `sudo chown root:debate .env && sudo chmod 640 .env`. With Docker: `chmod 600 .env`.
7. Restart the app. With Docker, run `docker compose up -d --build`.
8. While Google shows the status as **Testing**, only test users you list under **Audience** can sign in. Publish the app there when you are ready for everyone.
9. To show your app's name and logo when people choose **Continue with Google**, add the logo under **Branding**, the home page `https://your-site/`, the privacy policy `https://your-site/privacy` and the terms `https://your-site/terms`, and your domain under **Authorized domains**. Google then asks you to prove that you own the domain with Google Search Console and reviews the app, which can take a few days.

The app asks Google only for the name and email address. New people then choose speaker or coach. If an account with that email already exists, its password is needed once to connect the two, because sign-up does not verify email addresses. People who only use Google have no password in the app. An admin can give them one with **Reset password**. That always disconnects Google, in case someone else controls the Google account. To connect it again, the person chooses **Continue with Google** and enters the new password once.

## Email (optional)

With email on:

- People can reset a forgotten password themselves.
- New accounts get a link to confirm their address. Coaches can only add pupils who have confirmed. Pupils who are already in a team stay there. Google accounts count as confirmed.
- Speakers get a reminder the day before a debate or material is due, if it is not ticked off. They can turn this off on their profile page, under **Email reminders**.

The app sends email through a normal mailbox. In cPanel:

1. Open **Email Accounts** and create a mailbox, for example `no-reply@example.com`.
2. Click **Connect Devices** next to it. Note the outgoing server and the SMTP port, usually 465.
3. Put these in the `.env` file in the app's folder. Use `.env` here and not cPanel's form, because the daily reminder below cannot read the form. Keep the single quotes around the password. Without them, some characters such as `#` or `$` would change it:

```
BASE_URL=https://debate.example.com
SMTP_HOST=mail.example.com
SMTP_PORT=465
SMTP_USER=no-reply@example.com
SMTP_PASS='the mailbox password'
MAIL_FROM=no-reply@example.com
```

4. Restart the app, open the control panel and click **Send me a test email**.
5. If it lands in spam, open **Email Deliverability** in cPanel and repair what it lists.

The app checks for reminders every hour between 7:00 and 21:00, server time. Hosts such as cPanel stop the app when nobody uses it, so add a daily job there too. Open **Cron Jobs**, choose once a day, for example at 8:00, and use this command with your own username and Node version:

```
/home/you/nodevenv/debate-tracker/22/bin/node --no-warnings /home/you/debate-tracker/remind.js
```

With Application Manager, use `/opt/cpanel/ea-nodejs22/bin/node` as the first part. Running both is fine: each reminder is sent once. If some emails could not be sent, the job ends with an error and prints the reasons, so cPanel can email them to you. At most 200 emails go out per hour, and at most 150 of them are reminders. The others follow at the next check.

## Languages

The site is in English, Serbian (Latin) and Serbian (Cyrillic). People switch with the **c ć ћ** control. On a first visit, the site is in Serbian if the browser is set to Serbian, and in English otherwise. Emails use the language the person chose. Names, motions, comments and other things people type are never translated.

All translations are in `public/lang.js`. Only Latin script is written there, and Cyrillic is made from it. To change a word, edit the text on the right side and restart the app.

## Competition records from Debate Directory

Each team page has a **Competition record** tab. It shows both speakers' data from https://debatedirectory.com: speaker average at each tournament, skill rating over time, and points won above or below expectation for each motion type.

- Speakers are matched by account name. Accents and capital letters do not matter. A speaker can choose another profile, or show none, with **Wrong person?**. Admins can do this for anyone. The site's numbers are public, but a match by name is only a guess.
- A speaker's record is looked up once, when the account is created, and saved in the database. After that it changes only when the speaker or an admin clicks **Update record**, or when the account name or the chosen profile changes. If an update fails, the saved record stays.
- The server downloads the site's public data files and searches them itself, so no names of your users are sent to the site. It keeps the files and asks the site whether they changed, at most every 10 minutes, so most updates download nothing.
- Because records are saved, corrections and removals on the site show up here only after an update. If someone asks you to remove their data, use **Wrong person?** and **Show no record**, or delete the account.
- The lookup needs about 500 MB of free memory for a few seconds, and 50 MB of disk.
- Debate Directory has no official API. If the site changes its files, updates fail until this app is adjusted. Everything else keeps working. Ask the site's owners before you use this on a large public site.
- To turn it off, set `DIRECTORY=off`.

## Speech transcription (optional)

Each team page has two tabs for this:

- **Upload speech**: the first tab, and the one a team page opens on, since adding a speech is what people do most. A recording, and optionally the tournament, its date, the round (1 to 9, or OF, QF, SF, GF, ESLQF, ESLSF, ESLF, EFLSF, EFLF, NSF, NF), the position (PM, DPM, LO, DLO, GM, GW, OM, OW), the result, the speaker points (50 to 100) and the motion. Rounds 1 to 9 are placed 1st to 4th. Any other round is an outround, where the result is advanced or eliminated. These names are the same in every language.
- **Speeches**: the three newest speeches at the top (a speaker's own; for a coach, the team's), then the tournaments, newest first, then the rounds of the chosen tournament. Speeches without a tournament are under Practice. A speech has a self-study note by the speaker, feedback by the coach, and comments on single paragraphs, which sit beside the text on wide screens.

The server turns each recording into text with Whisper, an open speech model that runs on the server itself. Recordings are not sent to any other company, and each one is deleted once it has been transcribed.

With Docker, it is included. The first recording takes longer, because the model is downloaded then. Without Docker, install it in this folder (Python 3.11 or newer) and restart the app:

```
python3 -m venv venv
venv/bin/pip install -r requirements.txt
```

On Debian or Ubuntu you may need `sudo apt install python3-venv` first. On Windows, use `venv\Scripts\pip`. With the Linux service, use `sudo` for both commands.

Choose the model with `TRANSCRIBE_MODEL`:

| Model | Download | Memory | Time for a 7 minute speech on 2 processor cores |
|---|---|---|---|
| `small` (default) | 0.5 GB | 1.3 GB | about 2 minutes |
| `large-v3-turbo` | 1.6 GB | 2.7 GB | about 3 to 4 minutes |

Both are good in clear English. For Croatian and other smaller languages, use `large-v3-turbo`. Choosing the language when uploading also helps, because similar languages get mixed up. Transcripts contain mistakes, above all in names and with background noise, so speakers can correct the text.

Recordings can be up to 200 MB and 30 minutes (`TRANSCRIBE_MAX_MINUTES`). They are transcribed one at a time. If you use nginx, add `client_max_body_size 200m;` to the server block, because it refuses files over 1 MB otherwise.

## Update from an older version

Stop the app, make a backup, replace all files except the `data`, `backups` and `venv` folders and `.env`, and start it again. Version 1.14 adds a `lib` folder and a `public/js` folder; `public/app.js` is no longer used and can be deleted. Version 1.16 doubles existing skill levels once, for the new scale from 1 to 10. With the Linux service, versions before 1.10 have no `backups` folder: create it as shown in Run it with Node, copy the service file again, and run `sudo systemctl daemon-reload`. With Docker, run `docker compose up -d --build`. Accounts with a username from version 1.0 keep working: type the username in the Email box. An admin can change it to an email in the control panel.

## Backup

Once a day, the app copies the database to the `backups` folder, for example `tracker-2026-12-21.db`. It keeps the 7 newest daily copies. The first copy of each month is also kept as a monthly copy, for example `tracker-2026-12.db`, and the 2 newest monthly copies are kept. Older copies are deleted, but only after a new copy has been made and checked. The app looks every hour whether a copy is due, and when it starts. If the app is not running, as on cPanel when nobody uses the site, the copy is made the next time it runs.

The copies hold accounts, teams, progress and transcripts, so keep them private. They do not hold `.env`, or recordings that are still waiting to be transcribed.

The copies are on the same server, so they are lost if the server is lost. Download one now and then: in the control panel, click **Download backup**. It makes a fresh copy of the database at that moment, so it is never older than the click. Keep it somewhere private, away from the server.

To go back to a copy:

1. Stop the app.
2. In the `data` folder, move `tracker.db`, `tracker.db-wal` and `tracker.db-shm` somewhere else. The last two may not exist.
3. Copy the backup into `data`, name it `tracker.db`, and make sure that the user that runs the app owns it.
4. Start the app.

With Docker, the copies are in the `backups` volume. `docker compose cp app:/app/backups ./backups-copy` gets them out.

To make a full copy yourself, stop the app, copy the whole `data` folder, and start it again. With Docker, the folder is in the `data` volume:

```
docker compose stop
docker compose cp app:/app/data ./backup
docker compose start
```

With Docker, put a value that contains `$` in single quotes in the `.env` file, because Docker would replace it otherwise.

## Forgotten admin password

Use **Forgot password?** if email is on. Otherwise:

Run `create-admin.js` again with the same email. It prints a new temporary password.

## Tests

`npm test` checks the permissions, sign-in, email, speeches, the calendar, backups and database upgrades against a temporary database, and some small functions on their own (`test-units.js`). It needs no packages.

The other checks use tools that `npm install` puts in `node_modules`. The app itself does not need them.

| Command | What it does |
|---|---|
| `npm run lint` | ESLint looks for mistakes, and Prettier checks that the code is laid out the same way everywhere |
| `npm run format` | Lays out the code with Prettier and fixes what ESLint can. Run it before you commit |
| `npm run coverage` | `npm test`, and how much of the server code the tests run. It fails below 85% of branches or 95% of lines |
| `npm run test:browser` | Opens the site in Chromium and goes through the main tasks: sign-in, a team, a debate, a speech, a comment, the calendar, and the admin's first sign-in. The first time, run `npx playwright install chromium` |
| `npm run load-test` | Fills a temporary database with 10,000 people and measures response times with 100 users at once. `node tools/load-test.js 2000 50 10` uses 2,000 people, 50 at once, for 10 seconds |

GitHub runs these on every push and pull request (see `.github/workflows/ci.yml`): lint, `npm test` on Node.js 22.13, the newest 22 and 24, coverage, the browser tests, and the Docker image. In the image, it checks that the app starts and that the speech model transcribes a short spoken sentence. The results are in the repository's **Actions** tab, and as a tick or a cross next to each commit. Each week, Dependabot opens pull requests for newer versions of the tools, the speech packages, the Docker image and the GitHub actions (see `.github/dependabot.yml`).

## How the code is organised

The app needs no packages and has no build step. The browser loads the files in `public/` as they are.

| Where | What |
|---|---|
| `server.js` | Starts the web server and sends each request to the right part |
| `lib/accounts.js` | Sign-up, sign-in, passwords, email confirmation, personal settings |
| `lib/google.js` | Sign in with Google |
| `lib/teams.js` | Teams, skills, debates and materials |
| `lib/speeches.js` | Speech uploads, the transcription queue, notes and comments |
| `lib/records.js` | Competition records from Debate Directory |
| `lib/admin.js` | The control panel |
| `lib/calendar.js` | The calendar, and planned tournaments |
| `lib/feed.js` | The calendar link for Google Calendar and other calendar apps (`/cal/<secret>.ics`) |
| `lib/access.js` | Who may see and change what |
| `lib/sessions.js` | Sessions, limits on wrong passwords, links sent by email |
| `lib/common.js` | Errors and checks of what people send. `FIELD` has the label and longest length of each text people type |
| `lib/pages.js` | The files in `public/`, and the privacy policy and terms |
| `db.js` | The database, and its upgrades |
| `public/js/main.js` | The page starts here: it loads the other parts and shows the right page |
| `public/js/core.js` | Shared by all parts of the page: what it shows, the dialog, messages, talking to the server |
| `public/js/auth.js`, `team.js`, `speeches.js`, `records.js`, `calendar.js`, `admin.js`, `profile.js` | The sign-in pages, the team page, speeches, competition records, the calendar, the control panel, the profile page |
| `public/js/calgrid.js` | The calendar's months and which marks go on which day; tested without a browser |
| `public/rules.js` | Rounds, positions, results, languages, speaker points, skill levels and the largest upload. The page and the server both use it |
| `public/lang.js` | The translations |
| `tools/load-test.js` | The load test |

Each file in `lib/` has a list of `routes`. A route is `{ method, path, access, handle, body }`: `path` is a pattern for the address, `access` is `public`, `temp`, `user` or `admin`, and `handle({ req, res, user, params, data })` gives what is sent back. `params` holds the parts of the address that the pattern matched, and `data` the JSON that the browser sent. `body` is optional: `long` allows a longer request, and `file` takes a file instead of JSON. `server.js` explains these in more detail.

To change the database, add a step at the end of `UPGRADES` in `db.js`. Each step runs once on every database, in order. Never change an old step.
