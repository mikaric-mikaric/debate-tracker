# Debate tracker

A website for debate teams. Coaches set debates to watch and materials to learn, speakers tick them off and follow their skills, and everyone gets better feedback on speeches:

- **Training**: debates to watch and learning materials with due dates, and skill levels from 1 to 10
- **Speeches**: recordings are turned into text on your own server, and the team comments on them paragraph by paragraph
- **Competition record** and **Motions**: public results and motions from Debate Directory, and the team's own motion bank
- **Calendar**, **Timer** for practice rounds, and **References** (PDF, Markdown and text files)
- Teams of 1 to 5 speakers, and groups of 5 to 30 students, in English and Serbian

It needs Node.js 22.13 or newer and no other packages. Turning speech into text is optional and also needs Python. All data is in one SQLite file on your server.

## Try it

```
node create-admin.js you@example.com "Your Name"
node server.js
```

The first command prints a temporary password. Open http://localhost:3000 and sign in with it.

## Read more

| | |
|---|---|
| [docs/using.md](docs/using.md) | What each tab does, and what speakers, coaches and admins may do |
| [docs/hosting.md](docs/hosting.md) | Running the site on Linux, Docker or cPanel: domain and HTTPS, all settings, updates and backups |
| [docs/hosting.md#email-optional](docs/hosting.md#email-optional) | Turning on email, for password resets and reminders |
| [docs/hosting.md#speech-transcription-optional](docs/hosting.md#speech-transcription-optional) | Turning on speech transcription |
| [docs/code.md](docs/code.md) | How the code is organised, how to add to it, and the tests |

The app sends no data about its users to anyone, except what you turn on: Google sign-in and your own mailbox for email. The licence is [MIT](LICENSE).
