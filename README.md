# Debate tracker

A website for debate teams. It needs Node.js 22.13 or newer. Speech transcription is optional and also needs Python. Data is kept in one SQLite file, `data/tracker.db`.

## Roles

| | Speaker | Coach | Admin |
|---|---|---|---|
| See the team: coach, both speakers, skills, debates, materials | Own teams | Own teams | All teams |
| Tick debates and materials | Own boxes | Both speakers' boxes | Anyone's |
| Set skill levels and notes | Own | No | Anyone's |
| Upload, edit, delete speeches | Own | No (can read) | Anyone's |
| Comment on speeches | Own teams | Own teams | All teams |
| Add, edit, delete skills, debates, materials | No | Own teams | All teams |
| Create teams, replace speakers, delete teams | No | Own teams | All teams |
| Manage accounts | No | No | Yes |

Each team has one coach and two speakers. A coach can have many teams, and a speaker can be in many teams. Progress and skill levels are separate in each team. An admin can also be a team's coach.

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
sudo mkdir -p /opt/debate-tracker/data
sudo chown debate: /opt/debate-tracker/data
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
4. Add these environment variables: `BASE_URL` with your `https://` address, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` with a temporary password of at least 10 characters. On a small hosting plan, also set `TRANSCRIBE` and `DIRECTORY` to `off`.
5. Restart the app, open the address, and sign in. You choose your own password. Then remove `ADMIN_PASSWORD`.

The app has no packages to install, so you can skip "Run NPM Install". The host stops the app when nobody uses it and starts it again on the next visit. A transcription that is interrupted by this starts again from the beginning, so keep the page open until it is done.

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

## Settings (environment variables)

| Name | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port |
| `HOST` | `127.0.0.1` | Address to listen on |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | none | Creates the first admin when the app starts, if there is none. For hosts without a terminal |
| `DATA_DIR` | `./data` | Folder for the database |
| `BASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | none | Google sign-in, see below. These can also go in a `.env` file |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | off, port `465` | Email, see below. Port 587 works too |
| `TZ` | the server's | Time zone for reminders, for example `Europe/Zagreb` |
| `TRANSCRIBE` | `on` | Set to `off` to turn off speech transcription |
| `TRANSCRIBE_MODEL` | `small` | See Speech transcription below |
| `DIRECTORY` | `on` | Set to `off` to hide competition records |
| `TRUST_PROXY` | off | Set to `1` behind Caddy or nginx, so the limit on wrong passwords uses each visitor's address. The service file and Docker set it. Leave it off if visitors reach the app directly |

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

The app asks Google only for the name and email address. New people then choose speaker or coach. If an account with that email already exists, its password is needed once to connect the two, because sign-up does not verify email addresses. People who only use Google have no password in the app. An admin can give them one with **Reset password**.

## Email (optional)

With email on:

- People can reset a forgotten password themselves.
- New accounts get a link to confirm their address. Coaches can only add pupils who have confirmed. Pupils who are already in a team stay there. Google accounts count as confirmed.
- Speakers get a reminder the day before a debate or material is due, if it is not ticked off. They can turn this off with **Email reminders**.

The app sends email through a normal mailbox. In cPanel:

1. Open **Email Accounts** and create a mailbox, for example `no-reply@example.com`.
2. Click **Connect Devices** next to it. Note the outgoing server and the SMTP port, usually 465.
3. Put these in the `.env` file in the app's folder. Use `.env` here and not cPanel's form, because the daily reminder below cannot read the form. Keep the quotes around the password:

```
BASE_URL=https://debate.example.com
SMTP_HOST=mail.example.com
SMTP_PORT=465
SMTP_USER=no-reply@example.com
SMTP_PASS="the mailbox password"
MAIL_FROM=no-reply@example.com
```

4. Restart the app, open the control panel and click **Send me a test email**.
5. If it lands in spam, open **Email Deliverability** in cPanel and repair what it lists.

The app checks for reminders every hour between 7:00 and 21:00, server time. Hosts such as cPanel stop the app when nobody uses it, so add a daily job there too. Open **Cron Jobs**, choose once a day, for example at 8:00, and use this command with your own username and Node version:

```
/home/you/nodevenv/debate-tracker/22/bin/node /home/you/debate-tracker/remind.js
```

With Application Manager, use `/opt/cpanel/ea-nodejs22/bin/node` as the first part. Running both is fine: each reminder is sent once. At most 200 emails go out per hour.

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

Speakers can upload a recording in the **Speech history** tab. The server turns it into text with Whisper, an open speech model that runs on the server itself. Recordings are not sent to any other company, and each one is deleted once it has been transcribed.

With Docker, it is included. The first recording takes longer, because the model is downloaded then. Without Docker, install it in this folder (Python 3.10 or newer) and restart the app:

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

Stop the app, make a backup, replace all files except the `data` folder, `.env` and the `venv` folder, and start it again. With Docker, run `docker compose up -d --build`. Accounts with a username from version 1.0 keep working: type the username in the Email box. An admin can change it to an email in the control panel.

## Backup

Stop the app, copy the whole `data` folder, and start it again. With Docker, the folder is in the `data` volume:

```
docker compose stop
docker compose cp app:/app/data ./backup
docker compose start
```

## Forgotten admin password

Use **Forgot password?** if email is on. Otherwise:

Run `create-admin.js` again with the same email. It prints a new temporary password.

## Tests

`npm test` checks the permissions against a temporary database.
