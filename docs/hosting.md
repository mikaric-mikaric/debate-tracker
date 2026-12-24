# Running the site

How to set the site up on a server, its settings, updates and backups. The app needs Node.js 22.13 or newer, and nothing else; speech transcription is optional and also needs Python.

- [With Node](#run-it-with-node), [with Docker](#or-run-it-with-docker) or [with cPanel](#or-run-it-with-cpanel)
- [Your domain, with HTTPS](#put-it-on-your-domain-with-https)
- [Settings](#settings-environment-variables)
- [Privacy policy and terms](#privacy-policy-and-terms)
- Optional: [Google sign-in](#sign-in-with-google-optional), [email](#email-optional), [speech transcription](#speech-transcription-optional), [competition records](#competition-records-from-debate-directory)
- [Updates](#update-from-an-older-version), [backups](#backup), [a forgotten admin password](#forgotten-admin-password)
- [When something is slow or refused](#limits-and-slow-connections)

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

They can be set where the app is started (the service file, cPanel's form, Docker), or in a file named `.env` in the app's folder. Copy `.env.example` to start one. Restart the app after a change.

| Name | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port |
| `HOST` | `127.0.0.1` | Address to listen on |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | none | Creates the first admin when the app starts, if there is none. For hosts without a terminal |
| `DATA_DIR` | `./data` | Folder for the database, recordings that wait for their turn, and the files of Debate Directory |
| `BACKUP_DIR` | `./backups` | Folder for the backups |
| `BACKUP` | `on` | Set to `off` to turn off the daily and monthly backups |
| `BASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | none | Google sign-in, see below. Emails and the calendar link need `BASE_URL` too |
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

The pages describe only the features this site has turned on (Google sign-in, email, speech transcription, competition records). The text is in `lib/http/html/privacy.html` and `lib/http/html/terms.html`, in English and in Serbian Latin script. The Cyrillic version is made from the Latin one when the app starts, so edit only the Latin text. Words in `[[double brackets]]` stay in Latin script. Each page shows the language that the visitor chose; without JavaScript, it shows English. Parts between `<!--if google-->` and `<!--end-->` show only when that feature is on. Change the date at the top when you change the text. The text is a starting point, not legal advice.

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

## Speech transcription (optional)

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

## Competition records from Debate Directory

The Competition record tab and the Motions tab use the public data of https://debatedirectory.com.

- The server downloads the site's public data files and searches them itself, so no names of your users are sent to the site. It keeps the files and asks the site whether they changed, at most every 10 minutes, so most updates download nothing.
- Because records are saved, corrections and removals on the site show up here only after an update. If someone asks you to remove their data, use **Wrong person?** and **Show no record**, or delete the account.
- The lookup needs about 500 MB of free memory for a few seconds, and 50 MB of disk.
- Debate Directory has no official API. If the site changes its files, updates fail until this app is adjusted. Everything else keeps working. Ask the site's owners before you use this on a large public site.
- To turn it off, set `DIRECTORY=off`.

## Update from an older version

1. Make a backup: in the control panel, click **Download backup**.
2. Stop the app.
3. In the app's folder, delete the folders `lib` and `public`, so nothing of the old version stays in them. Do not touch `data`, `backups`, `venv` and `.env`: they hold your data and settings.
4. Copy the new files over the old ones, and start the app.

With Docker, replace the files and run `docker compose up -d --build`. The data is in volumes, so it stays.

With cPanel, use **Stop App** and **Start App** in Setup Node.js App. If you upload the zip, extract it in your home folder, not inside `debate-tracker`, because the zip has that folder in it. Afterwards, the footer of the site shows the new version number.

The database is brought up to date by itself, from any older version, the first time the new version starts. Going back is possible only with the backup.

Changes to know about, when you come from a version before:

- **1.34**: **Download backup** gives a zip with everything a new server needs, also the settings with their passwords. Before, it was only the database.
- **1.33.1**: 1.33.0 stayed at "Loading…" on hosts where the web server sends the files in `public` itself, such as LiteSpeed on cPanel. Use 1.33.1 or newer there.
- **1.33**: `db.js`, `mail.js`, `reminders.js`, `backup.js`, `directory.js`, the files that start with `test` and the folder `test-files` are no longer in the app's main folder. The old ones do nothing and can be deleted. The `data` folder can now also have `copies` and `incoming` in it, for files that are being sent; the app empties them itself.
- **1.23**: teams keep their speakers, and can then grow to five.
- **1.16**: skill levels from 1 to 5 are doubled once, for the new scale from 1 to 10.
- **1.10**: with the Linux service, create the `backups` folder as shown in [Run it with Node](#run-it-with-node), copy the service file again, and run `sudo systemctl daemon-reload`.

Accounts with a username from version 1.0 keep working: type the username in the Email box. An admin can change it to an email in the control panel.

## Backup

Once a day, the app copies the database to the `backups` folder, for example `tracker-2026-12-21.db`. It keeps the 7 newest daily copies. The first copy of each month is also kept as a monthly copy, for example `tracker-2026-12.db`, and the 2 newest monthly copies are kept. Older copies are deleted, but only after a new copy has been made and checked. The app looks every hour whether a copy is due, and when it starts. If the app is not running, as on cPanel when nobody uses the site, the copy is made the next time it runs.

The copies hold accounts, teams, progress and transcripts, so keep them private. They also hold the reference files. They do not hold `.env`, or recordings that are still waiting to be transcribed.

If the power of the server fails, the last moments of changes can be missing from the database, but the file itself is not damaged.

### Download a backup

The daily copies are on the same server, so they are lost if the server is lost. Download a backup now and then: in the control panel, click **Download backup**. The page shows how far it is, and the download starts by itself when the file is ready. On a slow server this can take some minutes. If it fails, the page says why, and the server log says more.

The file is a zip. Together with the code of the app, it is all you need to set the site up again:

| In the zip | What it is |
|---|---|
| `RESTORE.txt` | What to do with it |
| `.env` | The settings, also those that were set in cPanel's form or in the service file. The ones of the server itself, such as `PORT`, are switched off with a `#` |
| `data/tracker.db` | The whole database at that moment: accounts, teams, progress, motions, transcripts and reference files |
| `data/uploads/` | Recordings that were still waiting to be transcribed |

**Keep it somewhere private, away from the server.** It holds everyone's data, the email password and the Google secret. Every admin of the site can download it. The server deletes its own copy 15 minutes after the last download.

Not in it: the files of Debate Directory and the speech model, which the app downloads again by itself, and the daily copies. The zip can hold up to 4 GB. If a site ever has more, copy the `data` folder and `.env` yourself, as below.

### Set the site up again from a backup

On a new server:

1. Get the code from the repository. It must have the version in `RESTORE.txt` or a newer one.
2. Set the app up [with Node](#run-it-with-node), [with Docker](#or-run-it-with-docker) or [with cPanel](#or-run-it-with-cpanel), but do not start it yet. `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `create-admin.js` are not needed.
3. Unzip the backup in the app's folder, so that `.env` stands next to `server.js`. With the Linux service: `sudo chown -R debate: .env data`. With Docker, put the data into its volume:

   ```
   docker compose run --rm --no-deps -u root -v "$PWD/data:/restore:ro" app sh -c "cp -r /restore/. data/ && chown -R node:node data"
   ```

4. Look at `.env`. With Docker, set a value again when the line above it says so. If the site gets another address, change `BASE_URL` in `.env`, and the redirect address in your Google project. If the new server has more or fewer web servers in front of the app, change `TRUST_PROXY`.
5. Start the app. Everyone signs in as before.

For speech transcription, install its Python package again (see [Speech transcription](#speech-transcription-optional)). The Docker image has it already.

### Go back to a copy on the same server

1. Stop the app.
2. In the `data` folder, move `tracker.db`, `tracker.db-wal` and `tracker.db-shm` somewhere else. The last two may not exist.
3. Copy the backup into `data`, name it `tracker.db`, and make sure that the user that runs the app owns it. In a downloaded backup, it is `data/tracker.db`.
4. Start the app.

With Docker, the daily copies are in the `backups` volume. `docker compose cp app:/app/backups ./backups-copy` gets them out.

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

## Limits and slow connections

The app is made for about 100 people at once on a small server, and for phones on slow networks. These are its limits; most of them are in `lib/http/server.js`:

| What | Limit |
|---|---|
| Connections at the same time | 1000; more are refused until some close |
| A connection on which nothing moves | closed after 2 minutes |
| Text that is sent, such as a form | 300 KB, and 1 minute to arrive (transcripts and other long texts: 1.5 MB, and 5 minutes) |
| A recording | 200 MB, and an hour to arrive |
| A reference file | 20 MB |
| Transcriptions at the same time | 1; the others wait in line |

- An open page asks for changes every 20 seconds, only while it is in view. When the server does not answer, it asks less and less often, up to every 5 minutes. When nothing changed, the answer is a few bytes.
- Files are sent and received a piece at a time, so a large file does not fill the memory, and a download that broke off can go on where it stopped.
- Backups, Debate Directory and transcription run in processes of their own, so the site stays quick meanwhile.
- With nginx, the default time for a slow answer (`proxy_read_timeout`, 60 seconds) is enough.
- The app keeps some things in memory, such as the counts of wrong passwords and the line of recordings. Run **one** copy of it, not several behind a load balancer.
