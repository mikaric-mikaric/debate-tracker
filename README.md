# Debate tracker

A website for debate teams. It needs Node.js 22.13 or newer. Speech transcription is optional and also needs Python. Data is kept in one SQLite file, `data/tracker.db`.

## Roles

| | Speaker | Coach | Admin |
|---|---|---|---|
| See the team: coach, its speakers, skills, debates, materials | Own teams (in a group: only themselves) | Own teams and groups | All |
| Tick debates and materials | Own boxes | Every speaker's boxes | Anyone's |
| Set skill levels and notes | Own | No | Anyone's |
| Read speeches | Own and current teammates' (not in a group) | Current pupils' | Everyone's |
| Upload speeches, change their tournament details | Own | Current pupils' | Everyone's |
| Write the self-study note / the coach feedback | Self-study note, own | Coach feedback, current pupils' | Both, everyone's |
| Correct a transcript, delete a speech | Own | No | Everyone's |
| Share a speech outside the team | Own | No | Everyone's |
| Delete visitors' comments on a speech | Own speeches' | Current pupils' speeches' | All |
| Comment on paragraphs of a speech | Speeches they can read | Speeches they can read | All |
| Add, edit, delete skills, debates, materials | No | Own teams | All teams |
| See reference files | Those released to them, and files that others in their team or group added | All in own teams | All |
| Add reference files | Own files, shown at once | Own teams, with a schedule | All teams |
| Change, edit, delete reference files | Own files | All in own teams | All |
| Add, import, edit, delete motions in the motion bank | No | Own teams | All teams |
| Mark motions as practised (from any origin) | Own (in a group, sees only their own marks) | Every speaker's | Anyone's |
| Share debates, materials and files on a page of their own | Own reference files | Own teams | All teams (on the page of whoever added it) |
| Create teams and groups, replace speakers, delete them | No | Own teams | All teams |
| Add planned tournaments to the calendar | Own, and optionally the partner's | Current pupils' | Everyone's |
| Change or delete a planned tournament | Own | Current pupils' | Everyone's |
| Set the default skills for new teams | No | No | Yes |
| Manage accounts | No | No | Yes |

Each team has one coach and from 1 to 5 speakers, so it fits every format from Lincoln-Douglas (one speaker) to World Schools (up to five). A coach can have many teams, and a speaker can be in many teams. Progress and skill levels are separate in each team. An admin can also be a team's coach.

In a team of two, each speaker sees "You" and "Partner". In a larger team, the others are shown by name. When a speaker adds a planned tournament, **Also add it to my teammates' calendars** adds it for everyone else in the team.

On the Training tab, each speaker sees only their own box on a debate or material. The coach sees how many have finished it (Done by 1 of 3); opening that shows everyone's box. The filters (Left for…, Done by everyone) still show everyone's progress.

## Groups

A group is like a team for a class: one coach and from 5 to 30 students. Whether it is a team or a group is chosen when it is created, and it stays that way.

- A group has no skills. Everything else works as in a team: debates to watch, learning materials, due dates, reference files, speeches and the calendar.
- The coach adds a debate or material once, and every student in the group gets it. In the add dialog, **Add to these teams and groups** adds the same thing to several teams and groups at once.
- Each student sees only themselves: their own ticks, progress, speeches and planned tournaments. They see how many students the group has, but not their names, except on reference files that students add. Students in a group do not read each other's speeches.
- The coach sees one progress bar for the whole group, and each student's bar under **By student**. Each debate or material shows how many have finished it; opening it shows everyone's box.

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
- delete your account. You type your password (an account with only Google types its email), and the **Delete account** button works only after 5 seconds. It cannot be undone:
  - a speaker's speeches, notes, comments, ticks, skill levels, planned tournaments and records go. They leave their teams; a team with nobody left in it is deleted.
  - a coach's teams and groups go, with their debates, materials, reference files and motions. Their pupils keep their accounts, speeches and records.
  - the last admin cannot delete their account; another admin has to exist first.

## References

Each team and group page has a **References** tab, where the coach adds PDF, Markdown (`.md`) and text (`.txt`) files of up to 20 MB, with a title and a description. For each file, the coach chooses when pupils see it:

- **At once**: leave both settings empty.
- **From a date and time**: the file appears then, in the coach's own time zone.
- **Only after they finish** a chosen debate or material of that team: each pupil sees the file once they have ticked it off. If they clear the tick, the file is hidden again. If that debate or material is deleted, the file stays hidden until the coach chooses again.
- Both: from the date and time, and only for those who have finished.

The coach sees every file, when it appears and how many pupils see it now; pupils see only the files released to them, never the plan.

Speakers can add files too. A speaker's file shows at once, with no date or debate to wait for. Everyone in the team or group and the coach see it, with the name of the speaker who added it. The speaker who added it, the coach and admins can change or delete it. A speaker can also share their own files outside the team, on a shared page of their own, as the coach does.

**Editing Markdown and text files.** Whoever may change a file can edit a Markdown or text file on the page: open it, then **Edit**. The editor has **Write** and **Preview**, and buttons for bold, italic, headings, lists, quotes and links. **Save** keeps the changes, **Discard changes** drops them. A file that is in several teams changes in all of them. The same editor is used for the notes on speeches (self-study note and coach feedback) and on skill levels. A file can go to several teams and groups at once, unless it waits for a debate or material. PDFs open in the browser; Markdown and text files are shown on the page, and every file can be downloaded. Files are kept in the database, so the backups hold them too.

### A reference file as a learning material

When a coach adds or edits a learning material, the box **Link or local material name** takes a web link or the name of a reference file. Typing suggests the files of this team's References tab and the files the coach shares on their page. Pupils open a file through the material at once, even if References would show it to them later. Shared on the coach's page, the material's file opens there too. If the file is deleted from References, the material keeps its name but no longer opens it.

## Motions

Each team and group page has a **Motions** tab. The **Origin** box chooses where the motions come from:

- **Debate Directory** (the default): motions from every tournament on https://debatedirectory.com, newest first, with their tournament, round and motion types. They can be filtered by motion type and searched. The server downloads them when someone opens this list and the copy is more than a week old; nothing runs in the background. If the download fails, the old copy is used, and the next try waits an hour. The first download takes up to a minute. With `DIRECTORY=off`, this list is empty.
- **From your coach** (coaches see **Team bank**): the team's motion bank, below.
- **My speeches** (coaches see **Team speeches**): the motions of a speaker's own speeches; for the coach, those of the team's pupils.
- **debatedata.io**: shown, but not available yet.

**Random motion** picks one of the motions shown. **Tough motion** picks one of a type the speaker does worse than expected in on Debate Directory (any type with at least 5 rounds and a score below expectation). For a coach, it uses the team's pupils' average. In the team bank, Debate Directory's types are matched to the bank's categories. Without such data, the button is switched off and its tooltip says why. Motions from every origin can be marked as practised.

### Motion bank

The team's own motions, kept for that team or group. Everyone in it sees them.

- Each motion has its text, and optionally an info slide (up to 3000 characters) and a source, such as "WUDC 2025, Round 3". It also has a category (economics, politics, international relations and so on), a level (novice, intermediate or open) and a format (any, BP, WSDC, AP, LD or PF).
- The coach adds a motion with **Add motion**, also to several teams and groups at once, and changes or deletes it later. **Import** takes many motions at once, one per line, with the same category, level and format for all of them: up to 500 at a time. Empty lines are skipped, and so are motions the team already has, whatever their capital letters. A team or group holds at most 2000 motions.
- The list can be filtered by category, level and format, and searched. The newest motions are at the top. Each motion's info slide is folded under it.
- **Random motion** picks one of the motions that the filters show, never the same one twice in a row, and shows it large with its info slide. **Prepare** on a motion shows that one. Under it is a countdown of 15 or 30 minutes, with **Start**, **Pause** and **Reset**. It keeps time by the clock, so it stays right when the page is in the background.
- Each pupil ticks the motions they practised. The coach and admins can tick them for any pupil. In a team, everyone sees everyone's ticks; in a group, each student sees only their own, and the coach sees how many have practised each motion.

## Sharing outside the team

Speeches, debates, materials and reference files are seen only by the team, unless someone shares them. Each can be shared in one of two ways:

- **Anyone with the link**: people without an account can open it too.
- **Only people signed in to this site, with the link**: anyone with an account here, of any role, after signing in. Others see a page that asks them to sign in, and come back to the shared page once they have.

Links have a long secret part, so only people who were given them find them. Nothing shared is listed anywhere on the site.

**Speeches.** Open a speech in the **Speeches** tab and choose **Share**. Only its speaker (or an admin) can share it. A shared speech shows the speaker's name, the speech's details and the transcript, never the self-study notes, the coach's feedback or the team's comments. **Comments from visitors** lets people who read it comment: guests who are not signed in type a name, and people who are signed in comment under their own name. Their comments show under the speech for everyone who can read it, and in the team under **Comments from visitors**. The speaker, their coach and admins can delete any of them; a signed-in visitor can delete their own. One address (or one account) can add 10 comments in 15 minutes, and a speech takes 300 at most. **New link** stops the old link; choosing **Only the team** stops sharing.

**Materials.** When a coach adds or edits a debate, material or reference file, **Also share it outside the team** puts it on the coach's own page of shared materials. The page's link is on the coach's profile, under **Shared materials**, once something is shared. A thing added to several teams shows once. Due dates are never shown. A shared reference file shows from its date and time, if it has one; waiting for a debate or material applies to pupils only. On the page, people who are not signed in see how many more things signing in would show. **New link** on the profile stops the old link.

## Calendar

Each team page has a **Calendar** tab. Everyone in the team sees the same calendar. It shows two months side by side; the third column has the arrows, month and year to move to other months, the legend, and the list of what is on the day you click. On phones the three are stacked.

- **Tournaments**, by colour: recorded speeches and a Debate Directory entry (green), recorded speeches only (orange), Debate Directory only (blue), or planned (outline). A tournament from recorded speeches and one from Debate Directory are counted as the same when the speeches are dated on its first day or up to 3 days later. A tournament is shown on its first day.
- **Planned tournaments** are added with **Add planned tournament**: a name, a first day and an optional last day (31 days at most). A speaker adds them for themselves; the box **Also add it to my partner's calendar** is ticked at first and adds the same tournament for the other speaker. Coaches and admins choose the speaker. Once a recorded or Debate Directory tournament falls within a plan's days (or within 3 days of its first day), the plan is no longer shown.
- **Practice speeches** (no tournament) on the day they were uploaded, **due dates** of debates and materials, the days they were **completed**, and **skill level changes**. Level changes are saved from version 1.16 on; earlier ones are not known.
- A day's box shows one icon, with a small count of the other kinds that day, such as +2. The icon is the first of: planned tournament, tournament with recorded speeches and a Debate Directory entry, recorded speeches only, Debate Directory only, practice speech, due date, completed, level up, level down. Clicking the day lists everything.
- The legend's boxes hide or show each kind, and the tabs above it show everyone or only one speaker. A group's coach chooses a student from a list.

Speeches belong to the speaker, not to a team. When a speaker moves to another team, their new partner and new coach see all their earlier speeches, and the old ones no longer do. Deleting a team keeps its speakers' speeches.

## Speech timer

Each team and group page has a **Timer** tab for practice rounds. Choose a format, and the timer goes through its speeches in order:

| Format | Speeches | Points of information |
|---|---|---|
| British Parliamentary | PM, LO, DPM, DLO, MG, MO, GW, OW, 7 minutes each | From 1:00 to 6:00 |
| World Schools | Three speakers for each side, Proposition first, 8 minutes each; then the Opposition reply and the Proposition reply, 4 minutes | From 1:00 to 7:00, none in replies |
| Asian Parliamentary | PM, LO, DPM, DLO, GW, OW, 7 minutes each; then the Opposition reply and the Government reply, 4 minutes | From 1:00 to 6:00, none in replies |
| Lincoln-Douglas | AC 6, CX 3, NC 7, CX 3, 1AR 4, NR 6, 2AR 3 minutes; 4 minutes of prep time for each side | None |
| Public Forum | Constructives 4, crossfire 3, rebuttals 4, crossfire 3, summaries 3, grand crossfire 3, final focus 2 minutes, Pro first; 3 minutes of prep time for each team | None |
| Custom | One speech of 1 to 60 minutes, with or without a protected first and last minute | Between the protected minutes |

- **Count up** shows the time spoken, with the time left under it; **Count down** shows the time left (time over with a minus), with the time spoken under it. Switching keeps the time, and the choice is remembered in this browser. In formats with points of information, it shows whether they are allowed or it is protected time. The last 30 seconds are in the hot colour, and the whole box changes colour once time is up.
- Bells: one when protected time ends and one when it starts again, two at the end of the speech, and three when the 15 seconds of grace are over. **Mute bells** turns them off in this browser. The bells are made by the browser itself, with no sound files.
- Only the short name of the speech shows (PM); the long one is in its tooltip. **Start** sits in the middle of the box, with previous speech, reset and next speech as icons under it.
- While POIs are allowed, **POIs allowed** is a button. Pressing it counts 15 seconds for a point of information, and the button flashes when they are over, so the judge sees it is time to cut it off. Pressing it again stops the count. There is no bell for it.
- Prep time counts down for each side, with its own **Start**. Only one side prepares at a time. Two bells ring when a side has used it all.
- Keys: Space starts and pauses, N goes to the next speech and P to the previous one. They do nothing while you type in a box.
- The time is taken from the computer's clock, so it stays right when the tab is in the background. The timer keeps running while you look at other tabs of the same team, and stops when the page is closed or reloaded. Nothing is saved on the server.

## Accounts

Anyone who can open the site can sign up with a name, email and password, as a speaker or a coach. Nobody can sign up as an admin. A coach then creates a team or a group by entering the email addresses of its speakers, one per line. They need accounts first. Speakers do not have to accept.

An admin can give a team to another coach, or change its pupils, with **Edit** in the control panel. Its debates, materials, files and motions stay with the team, whoever added them; what was shared outside the team moves to the new coach's page of shared materials. The control panel's **Tab order** sets the order of the tabs on every team page, for everyone; Upload speech always stays first. People see a new order the next time they open the site.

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
- The Motions tab uses the same files (see Motions above).
- To turn it off, set `DIRECTORY=off`.

## Speech transcription (optional)

Each team page has two tabs for this:

- **Upload speech**: the first tab, and the one a team page opens on, since adding a speech is what people do most. It always stays in view; when the other tabs do not fit, they scroll sideways with arrows at their ends. On phones it is a row of its own. A recording, and optionally the tournament, its date, the round (1 to 9, or OF, QF, SF, GF, ESLQF, ESLSF, ESLF, EFLSF, EFLF, NSF, NF), the position (PM, DPM, LO, DLO, GM, GW, OM, OW), the result, the speaker points (50 to 100) and the motion. Rounds 1 to 9 are placed 1st to 4th. Any other round is an outround, where the result is advanced or eliminated. These names are the same in every language.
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

Stop the app, make a backup, replace all files except the `data`, `backups` and `venv` folders and `.env`, and start it again. Versions 1.28 and 1.30 also upgrade the database by themselves (1.30 adds a table for the tab order), so that a learning material can be a reference file. Versions 1.23 and 1.24 upgrade the database by themselves the first time they start: existing teams keep their two speakers and everything else, and can then grow to five, and nothing is shared until someone shares it. They need no new folders or settings. Version 1.14 adds a `lib` folder and a `public/js` folder; `public/app.js` is no longer used and can be deleted. Version 1.16 doubles existing skill levels once, for the new scale from 1 to 10. With the Linux service, versions before 1.10 have no `backups` folder: create it as shown in Run it with Node, copy the service file again, and run `sudo systemctl daemon-reload`. With Docker, run `docker compose up -d --build`. Accounts with a username from version 1.0 keep working: type the username in the Email box. An admin can change it to an email in the control panel.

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

`npm test` checks the permissions, sign-in, email, speeches, the calendar, backups, database upgrades, team and group sizes and reference files (`test-groups.js`), sharing and visitors' comments (`test-share.js`), the motion bank (`test-motions.js`), answers the browser may keep and the limits on uploads and request sizes (`test-security.js`), email and reminders through a stand-in mail server (`test-smtp.js`), the control panel, `create-admin.js` and how the server answers bad requests (`test-admin.js`), deleting an account, giving a team to another coach and the tab order (`test-goodbye.js`) against a temporary database, and some small functions on their own, such as the speech timer's formats and bells (`test-units.js`). It needs no packages.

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
| `lib/refs.js` | Reference files, and when pupils see them |
| `lib/motions.js` | The motion bank, motions from Debate Directory and from speeches, Tough motion, and the motions each pupil practised |
| `lib/share.js` | Sharing speeches and materials outside the team, and visitors' comments |
| `lib/goodbye.js` | Deleting your own account, with everything that is yours |
| `lib/settings.js` | Settings for the whole site, such as the order of the tabs |
| `lib/feed.js` | The calendar link for Google Calendar and other calendar apps (`/cal/<secret>.ics`) |
| `lib/access.js` | Who may see and change what |
| `lib/sessions.js` | Sessions, limits on wrong passwords, links sent by email |
| `lib/common.js` | Errors and checks of what people send. `FIELD` has the label and longest length of each text people type |
| `lib/pages.js` | The files in `public/`, and the privacy policy and terms |
| `db.js` | The database, and its upgrades |
| `public/js/main.js` | The page starts here: it loads the other parts and shows the right page |
| `public/js/core.js` | Shared by all parts of the page: what it shows, the dialog, messages, talking to the server, dates, and adding something to several teams |
| `public/js/auth.js`, `team.js`, `training.js`, `speeches.js`, `upload.js`, `records.js`, `calendar.js`, `refs.js`, `shared.js`, `admin.js`, `profile.js` | The sign-in pages, the team page and its row of tabs, the Training tab, speeches, the Upload speech tab, competition records, the calendar, reference files, the pages that open from a shared link, the control panel, the profile page |
| `public/js/ticks.js`, `files.js` | The boxes speakers tick on debates, materials and motions; reference files, as the References tab and the shared page show them |
| `public/js/mdedit.js` | The small Markdown editor for reference files and notes |
| `public/js/markdown.js` | Markdown read into plain blocks, which `files.js` draws as text; tested without a browser |
| `public/js/motions.js` | The Motions tab: the origin, filters, a random or tough motion with its preparation countdown, and the list |
| `public/js/calgrid.js` | The calendar's months and which marks go on which day; tested without a browser |
| `public/js/timer.js` | The Timer tab: the clock, its buttons and keys, prep time and the bells |
| `public/js/timing.js` | The timer's formats, when points of information are allowed and when the bells ring; tested without a browser |
| `public/rules.js` | Rounds, positions, results, languages, speaker points, skill levels, team and group sizes, reference file types, the motion bank's categories, levels and formats, and the largest uploads. The page and the server both use it |
| `public/lang.js` | The translations |
| `tools/load-test.js` | The load test |

Each file in `lib/` has a list of `routes`. A route is `{ method, path, access, handle, body }`: `path` is a pattern for the address, `access` is `public`, `temp`, `user` or `admin`, and `handle({ req, res, user, params, data })` gives what is sent back. `params` holds the parts of the address that the pattern matched, and `data` the JSON that the browser sent. `body` is optional: `long` allows a longer request, and `file` takes a file instead of JSON. `server.js` explains these in more detail.

A `GET` answer from `/api/` carries an `ETag`, a code made from its contents, with `Cache-Control: private, no-cache`. The page asks for the team every 20 seconds, so the browser keeps its last copy and the server answers `304 Not Modified` when nothing changed. Errors, the control panel and downloads are never kept (`no-store`), and signing out empties what the browser kept.

To change the database, add a step at the end of `UPGRADES` in `db.js`. Each step runs once on every database, in order. Never change an old step.
