'use strict';
// Languages: English, Serbian in Latin script and Serbian in Cyrillic script.
// The English text is the key. Only Latin script is written here; Cyrillic is made from it, letter by letter.
// {0}, {1} are filled in later and never converted, so names and links stay as people wrote them.
// [[Text]] in double brackets stays in Latin script too. To change a translation, edit the text on the right.
// The server uses this file as well, for emails.
const Lang = (() => {
  // Serbian has three plural forms: 1 runda, 2 runde, 5 rundi
  const plural = (n, one, few, many) => {
    const a = Math.abs(n) % 10,
      b = Math.abs(n) % 100;
    return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
  };

  const SR = {
    // Sign in and accounts
    Language: 'Jezik',
    'Dark theme': 'Tamna tema',
    'Light theme': 'Svetla tema',
    'Loading…': 'Učitavanje…',
    'This page needs JavaScript.': 'Ovoj stranici je potreban [[JavaScript]].',
    'Sign in': 'Prijavi se',
    'Sign out': 'Odjavi se',
    Email: 'Imejl',
    Password: 'Lozinka',
    'Create an account': 'Napravi nalog',
    'Create account': 'Napravi nalog',
    'I already have an account': 'Već imam nalog',
    'Continue with Google': 'Nastavi preko [[Google]] naloga',
    'Forgot password?': 'Zaboravljena lozinka?',
    'Back to sign in': 'Nazad na prijavu',
    Cancel: 'Otkaži',
    Save: 'Sačuvaj',
    Undo: 'Poništi',
    'Reset your password': 'Nova lozinka',
    'Enter the email you sign in with. You will get a link to choose a new password.':
      'Unesi imejl kojim se prijavljuješ. Dobićeš link za izbor nove lozinke.',
    'Send link': 'Pošalji link',
    'If there is an account with that email, a link is on its way. Check your spam folder too.':
      'Ako postoji nalog sa tim imejlom, link stiže uskoro. Proveri i neželjenu poštu.',
    'Confirm your email': 'Potvrdi imejl',
    'This shows that the email address of your Debate tracker account is yours.':
      'Time pokazuješ da je imejl adresa tvog [[Debate tracker]] naloga zaista tvoja.',
    'Confirm email': 'Potvrdi imejl',
    '{0} is confirmed.': 'Adresa {0} je potvrđena.',
    'Choose a new password': 'Izaberi novu lozinku',
    'Use at least 10 characters. You will be signed out on your other devices.':
      'Najmanje 10 znakova. Na ostalim uređajima slede odjava i nova prijava.',
    'New password': 'Nova lozinka',
    'Repeat new password': 'Ponovi novu lozinku',
    'Save password': 'Sačuvaj lozinku',
    'The new passwords do not match.': 'Nove lozinke se ne poklapaju.',
    'Your new password is saved.': 'Nova lozinka je sačuvana.',
    Speaker: 'Govornik',
    Coach: 'Trener',
    Admin: 'Administrator',
    speaker: 'govornik',
    coach: 'trener',
    admin: 'administrator',
    'Full name': 'Ime i prezime',
    'I am a': 'Uloga',
    'Password (at least 10 characters)': 'Lozinka (najmanje 10 znakova)',
    'Repeat password': 'Ponovi lozinku',
    'The passwords do not match.': 'Lozinke se ne poklapaju.',
    'Connect Google': 'Poveži [[Google]] nalog',
    'There is already an account for {0}. Enter its password once to connect it. After that you can use either way to sign in.':
      'Već postoji nalog za {0}. Unesi njegovu lozinku jednom da ga povežeš. Posle toga možeš da se prijaviš na oba načina.',
    Connect: 'Poveži',
    'Finish your account': 'Dovrši nalog',
    'You are signing up with {0}.': 'Praviš nalog sa adresom {0}.',
    'Choose your password': 'Izaberi lozinku',
    'Welcome, {0}. Replace your temporary password to continue. Use at least 10 characters.':
      'Zdravo, {0}. Zameni privremenu lozinku da nastaviš. Najmanje 10 znakova.',
    'Temporary password': 'Privremena lozinka',
    'Change password': 'Promeni lozinku',
    'Current password': 'Trenutna lozinka',
    'New password (at least 10 characters)': 'Nova lozinka (najmanje 10 znakova)',
    'Password changed. Your other devices were signed out.': 'Lozinka je promenjena. Ostali uređaji su odjavljeni.',
    'Send the link again': 'Pošalji link ponovo',
    'A new link is on its way to {0}. Check your spam folder too.':
      'Novi link stiže na {0}. Proveri i neželjenu poštu.',
    'Email reminders': 'Podsetnici',
    'Email me the day before something is due': 'Pošalji mi imejl dan pre roka',
    Yes: 'Da',
    No: 'Ne',
    'Reminders go to {0}.': 'Podsetnici stižu na {0}.',
    'Reminders start once you confirm {0}.': 'Podsetnici počinju kada potvrdiš adresu {0}.',
    'Google sign-in did not work. Try again, or use your email and password.':
      'Prijava preko [[Google]] naloga nije uspela. Pokušaj ponovo ili koristi imejl i lozinku.',
    'Google sign-in was cancelled.': 'Prijava preko [[Google]] naloga je otkazana.',
    'Open the link we sent to {0} to confirm your email.': 'Otvori link koji je poslat na {0} da potvrdiš imejl.',
    'Coaches can add you to a team after that.': 'Posle toga treneri mogu da te dodaju u tim.',
    'Could not reach the server. Check your connection and try again.':
      'Server nije dostupan. Proveri internet vezu i pokušaj ponovo.',
    'You were signed out. Sign in again.': 'Prijava je istekla. Prijavi se ponovo.',
    'Something went wrong.': 'Nešto nije u redu.',

    // Teams
    Team: 'Tim',
    Teams: 'Timovi',
    'Open a team': 'Otvori tim',
    'No team yet': 'Još nema tima',
    'Ask your two pupils to create speaker accounts. Then create a team with their email addresses.':
      'Zamoli svoja dva učenika da naprave naloge govornika. Zatim napravi tim sa njihovim imejl adresama.',
    'Give your coach the email you signed up with: {0}. Your team shows up here once they add you.':
      'Daj treneru imejl sa kojim je napravljen nalog: {0}. Tim će se pojaviti ovde kada te trener doda.',
    'Create team': 'Napravi tim',
    'Edit team': 'Izmeni tim',
    'Delete team': 'Obriši tim',
    'Delete team?': 'Obrisati tim?',
    'Team name': 'Ime tima',
    "First pupil's email": 'Imejl prvog učenika',
    "Second pupil's email": 'Imejl drugog učenika',
    'If you replace a pupil, they lose access to this team. Their progress comes back if you add them again.':
      'Ako zameniš učenika, on gubi pristup ovom timu. Njegov napredak se vraća ako ga ponovo dodaš.',
    'Both pupils need a speaker account first.': 'Oba učenika prvo moraju da imaju nalog govornika.',
    '"{0}" and all its skills, debates, materials, speeches and progress will be deleted. This cannot be undone.':
      'Biće obrisan tim „{0}“ sa svim veštinama, debatama, materijalima, govorima i napretkom. Ovo ne može da se poništi.',
    '"{0}" and all its skills, debates, materials, speeches and progress will be deleted. The people stay. This cannot be undone.':
      'Biće obrisan tim „{0}“ sa svim veštinama, debatama, materijalima, govorima i napretkom. Nalozi ostaju. Ovo ne može da se poništi.',
    '(you)': '(ti)',
    You: 'Ti',
    Partner: 'Partner',
    you: 'ti',
    'your partner': 'partner',
    and: 'i',
    Speakers: 'Govornici',
    View: 'Prikaz',
    Training: 'Trening',
    'Speech history': 'Govori',
    'Competition record': 'Takmičenja',

    // Skills, debates and materials
    Skills: 'Veštine',
    Skill: 'Veština',
    'Add skill': 'Dodaj veštinu',
    'Edit skill': 'Izmeni veštinu',
    'Delete skill?': 'Obrisati veštinu?',
    '"{0}" and both speakers\' levels and notes for it will be deleted. This cannot be undone.':
      'Biće obrisana veština „{0}“ sa nivoima i beleškama oba govornika. Ovo ne može da se poništi.',
    'No skills yet. Add one so the speakers can set their levels.':
      'Još nema veština. Dodaj prvu da bi govornici uneli svoj nivo.',
    'No skills yet. Your coach adds them.': 'Još nema veština. Dodaje ih trener.',
    '{0}, level': '{0}, nivo',
    '{0}: {1} of 10': '{0}: {1} od 10',
    '{0} of 10': '{0} od 10',
    'Not rated': 'Bez ocene',
    Note: 'Beleška',
    'Add note': 'Dodaj belešku',
    'Edit note': 'Izmeni belešku',
    'Edit note on {0} for {1}': 'Izmeni belešku: {0}, {1}',
    'Add note on {0} for {1}': 'Dodaj belešku: {0}, {1}',
    '{0}: note for {1}': '{0}: beleška, {1}',
    'Debates to watch': 'Debate za gledanje',
    'Filter debates': 'Filtriraj debate',
    'Add debate': 'Dodaj debatu',
    'Edit debate': 'Izmeni debatu',
    'Delete debate?': 'Obrisati debatu?',
    '{0} of {1} watched': 'odgledano {0} od {1}',
    'Watched {0}': 'Odgledano {0}',
    'Watched {0}, late': 'Odgledano {0}, kasno',
    'Not watched': 'Nije odgledano',
    'Watched by {0}.': 'Odgledano: {0}.',
    'No debates yet. Your coach adds them.': 'Još nema debata. Dodaje ih trener.',
    'No debates yet. Both speakers will see what you add.': 'Još nema debata. Oba govornika vide ono što dodaš.',
    'Learning materials': 'Materijali za učenje',
    'Filter materials': 'Filtriraj materijale',
    'Add material': 'Dodaj materijal',
    'Edit material': 'Izmeni materijal',
    'Delete material?': 'Obrisati materijal?',
    '{0} of {1} completed': 'završeno {0} od {1}',
    'Completed {0}': 'Završeno {0}',
    'Completed {0}, late': 'Završeno {0}, kasno',
    'Not completed': 'Nije završeno',
    'Completed by {0}.': 'Završeno: {0}.',
    'No materials yet. Your coach adds them.': 'Još nema materijala. Dodaje ih trener.',
    'No materials yet. Both speakers will see what you add.': 'Još nema materijala. Oba govornika vide ono što dodaš.',
    All: 'Sve',
    'Left for {0}': 'Preostalo: {0}',
    'Left for you': 'Preostalo tebi',
    'Left for partner': 'Preostalo partneru',
    'Cleared for you.': 'Poništeno.',
    'Watched by you.': 'Odgledano.',
    'Completed by you.': 'Završeno.',
    '{0}: your note': '{0}: tvoja beleška',
    'Both done': 'Oba gotova',
    'Nothing finished by both yet.': 'Još ništa nisu završila oba govornika.',
    'Nothing left.': 'Nema više ničega.',
    'Cleared for {0}.': 'Poništeno: {0}.',
    'Due next': 'Sledeći rokovi',
    'Due next, {0} late': 'Sledeći rokovi, kasni: {0}',
    'Due today': 'Rok je danas',
    'Due tomorrow': 'Rok je sutra',
    'Due {0}': 'Rok: {0}',
    'Due date was {0}': 'Rok je bio {0}',
    'Late, was due {0}': 'Kasni, rok: {0}',
    'And {0} more below.': 'I još {0} ispod.',
    'Watch on YouTube': 'Gledaj na [[YouTube]]-u',
    'Open link': 'Otvori link',
    'YouTube link': '[[YouTube]] link',
    Link: 'Link',
    Motion: 'Teza',
    Comment: 'Komentar',
    'Comments (optional)': 'Komentari (nije obavezno)',
    'Due date (optional)': 'Rok (nije obavezno)',
    'Add to these teams': 'Dodaj ovim timovima',
    Edit: 'Izmeni',
    Delete: 'Obriši',
    'Edit {0}': 'Izmeni: {0}',
    'Delete {0}': 'Obriši: {0}',
    '"{0}" and its completion dates will be deleted for both speakers. This cannot be undone.':
      'Stavka „{0}“ i njeni datumi biće obrisani za oba govornika. Ovo ne može da se poništi.',

    // Competition record
    'Find profile': 'Pronađi profil',
    'Find the right profile': 'Pronađi pravi profil',
    'Name on tabs, or a Debate Directory link': 'Ime sa turnira ili [[Debate Directory]] link',
    'Look up': 'Potraži',
    'Use account name': 'Koristi ime sa naloga',
    'Show no record': 'Ne prikazuj rezultate',
    'Use this if the record belongs to someone else with the same name, or if tournaments spell the name differently.':
      'Koristi ovo ako rezultati pripadaju nekome sa istim imenom ili ako je ime na turnirima drugačije zapisano.',
    'Updating…': 'Ažuriranje…',
    'Update record': 'Ažuriraj rezultate',
    'Wrong person?': 'Pogrešna osoba?',
    'Try again': 'Pokušaj ponovo',
    'Check again': 'Proveri ponovo',
    'Saved {0}.': 'Sačuvano: {0}.',
    'The last update failed, so this is the older record. {0}':
      'Poslednje ažuriranje nije uspelo, pa su ovo stariji rezultati. {0}',
    'Looking up this name on Debate Directory. The first time can take a minute.':
      'Ime se traži na sajtu [[Debate Directory]]. Prvi put to može da potraje oko minut.',
    'Debate Directory could not be reached. The name was not looked up yet.':
      'Sajt [[Debate Directory]] nije dostupan. Ime još nije potraženo.',
    'No competition record is shown.': 'Rezultati se ne prikazuju.',
    'No profile with this name is available on Debate Directory. The site sometimes hides profiles during a tournament.':
      'Na sajtu [[Debate Directory]] nema profila sa ovim imenom. Sajt ponekad sakrije profile dok traje turnir.',
    'Several people on Debate Directory have this name.': 'Više osoba na sajtu [[Debate Directory]] ima ovo ime.',
    'Choose the right one.': 'Izaberi pravu.',
    Choose: 'Izaberi',
    'None of these': 'Nijedna od ovih',
    '{0} tournaments': n => '{0} ' + plural(n, 'turnir', 'turnira', 'turnira'),
    'last seen {0}': 'poslednji put {0}',
    Profile: 'Profil',
    'Matched by name': 'Pronađeno po imenu',
    'Speaks (last 30)': 'Prosek (poslednjih 30)',
    Rating: 'Rejting',
    'Peak rating': 'Najviši rejting',
    'Points per prelim': 'Bodovi po rundi',
    'Speaker average at each tournament': 'Prosek govorničkih poena po turniru',
    'No speaker scores published.': 'Govornički poeni nisu objavljeni.',
    'Skill rating over time': 'Rejting kroz vreme',
    'Not enough tournaments for a rating history yet.': 'Još nema dovoljno turnira za istoriju rejtinga.',
    'Points by motion type': 'Bodovi po vrsti teze',
    'Points per round above or below what was expected against those opponents, compared with the speaker’s own average.':
      'Bodovi po rundi iznad ili ispod očekivanih protiv tih protivnika, u poređenju sa prosekom samog govornika.',
    'No motion type has 5 or more rounds yet.': 'Još nijedna vrsta teze nema 5 ili više rundi.',
    '{0} rounds': n => '{0} ' + plural(n, 'runda', 'runde', 'rundi'),
    'All {0} tournaments': 'Svi turniri ({0})',
    Date: 'Datum',
    Tournament: 'Turnir',
    'Speaker average': 'Prosek poena',
    '{0}. {1} points, from {2} on {3} to {4} on {5}. Use the arrow keys to read each one.':
      '{0}. Broj tačaka: {1}, od {2} ({3}) do {4} ({5}). Strelicama čitaš jednu po jednu.',
    'Data from': 'Podaci:',
    'Records are saved here and change only when someone updates them. Names are matched automatically, so check that it is the right person.':
      'Rezultati se čuvaju ovde i menjaju se samo kada ih neko ažurira. Imena se povezuju automatski, zato proveri da li je to prava osoba.',
    Feminism: 'Feminizam',
    Philosophy: 'Filozofija',
    Military: 'Vojska',
    Government: 'Vlast',
    Business: 'Poslovanje',
    Economics: 'Ekonomija',
    Labour: 'Rad',
    Policy: 'Javne politike',
    Technology: 'Tehnologija',
    Medicine: 'Medicina',
    History: 'Istorija',
    Education: 'Obrazovanje',
    'Social justice': 'Socijalna pravda',
    'International Relations': 'Međunarodni odnosi',
    Environment: 'Životna sredina',
    Media: 'Mediji',
    'Individual choice': 'Lični izbor',
    Religion: 'Religija',
    Narratives: 'Narativi',
    Sport: 'Sport',
    Art: 'Umetnost',
    Hypotheticals: 'Hipotetičke teze',
    Rights: 'Prava',
    Relationships: 'Odnosi među ljudima',
    Development: 'Razvoj',
    'Criminal Justice': 'Krivično pravo',

    // Speeches and feedback
    'Upload speech': 'Dodaj govor',
    'Edit speech': 'Izmeni govor',
    'Delete speech?': 'Obrisati govor?',
    'Filter speeches': 'Filtriraj govore',
    'Recordings are transcribed on this server and then deleted. Your team can read the transcripts and leave feedback.':
      'Snimci se na ovom serveru pretvaraju u tekst, a zatim brišu. Tvoj tim može da čita transkripte i ostavlja komentare.',
    'Transcription is not set up on this server yet.': 'Pretvaranje govora u tekst još nije podešeno na ovom serveru.',
    'The README explains how.': 'Uputstvo je u fajlu [[README]].',
    'No speeches here yet.': 'Ovde još nema govora.',
    'No speeches yet. Speakers can upload a recording of a speech and get its text.':
      'Još nema govora. Govornici mogu da dodaju snimak i dobiju njegov tekst.',
    'No motion yet': 'Još nema teze',
    'No position yet': 'još nema pozicije',
    'Uploading…': 'Slanje…',
    'Waiting to be transcribed…': 'Čeka na red…',
    'Transcribing… {0}%': 'Pretvaranje u tekst… {0}%',
    '{0} long, {1} words': (d, n) => 'trajanje {0}, {1} ' + plural(n, 'reč', 'reči', 'reči'),
    '{0} words per minute': n => '{0} ' + plural(n, 'reč', 'reči', 'reči') + ' u minutu',
    '1 comment': '1 komentar',
    '{0} comments': n => '{0} ' + plural(n, 'komentar', 'komentara', 'komentara'),
    'Read transcript': 'Pročitaj transkript',
    'Hide transcript': 'Sakrij transkript',
    Transcript: 'Transkript',
    Copy: 'Kopiraj',
    'Transcript copied.': 'Transkript je kopiran.',
    'Copying is blocked here. Select the text and copy it yourself.':
      'Kopiranje je ovde blokirano. Označi tekst i kopiraj ga ručno.',
    'Transcription progress': 'Napredak pretvaranja u tekst',
    '"{0}", its transcript and its feedback will be deleted. This cannot be undone.':
      'Govor „{0}“, njegov transkript i komentari biće obrisani. Ovo ne može da se poništi.',
    'Comment on the speech': 'Komentar na govor',
    'Comment on this paragraph': 'Komentar na ovaj pasus',
    'Comment on paragraph {0}': 'Komentar na pasus {0}',
    'Add comment': 'Dodaj komentar',
    'Edit comment': 'Izmeni komentar',
    'Delete comment': 'Obriši komentar',
    'Delete comment?': 'Obrisati komentar?',
    'This cannot be undone.': 'Ovo ne može da se poništi.',
    'About a part that was changed: “{0}…”': 'O delu koji je izmenjen: „{0}…“',
    'Feedback on the whole speech': 'Komentari na ceo govor',
    'No feedback yet.': 'Još nema komentara.',
    'Add feedback': 'Dodaj komentar',
    Position: 'Pozicija',
    'Date of the speech': 'Datum govora',
    'Language spoken': 'Jezik govora',
    'Detect automatically': 'Prepoznaj automatski',
    'Choose a recording.': 'Izaberi snimak.',
    'This file is larger than 200 MB. Use an audio file instead of a video.':
      'Fajl je veći od 200 [[MB]]. Umesto videa koristi audio snimak.',
    Upload: 'Pošalji',
    'The server refused this file because it is too large.': 'Server je odbio fajl jer je prevelik.',
    'The upload was interrupted. Try again.': 'Slanje je prekinuto. Pokušaj ponovo.',
    'You can fill in the motion and position now or later.': 'Tezu i poziciju možeš da uneseš sada ili kasnije.',
    'Recording (audio or video, one speech)': 'Snimak (audio ili video, jedan govor)',
    'Prime Minister': 'Premijer',
    'Leader of Opposition': 'Vođa opozicije',
    'Deputy Prime Minister': 'Zamenik premijera',
    'Deputy Leader of Opposition': 'Zamenik vođe opozicije',
    'Member of Government': 'Član vlade',
    'Member of Opposition': 'Član opozicije',
    'Government Whip': 'Vip vlade',
    'Opposition Whip': 'Vip opozicije',

    // Speeches by tournament. Round, position and outround names (PM, QF, ESLSF…) stay the same in every language.
    Speeches: 'Govori',
    'Your newest speeches': 'Tvoji najnoviji govori',
    'Newest speeches': 'Najnoviji govori',
    Tournaments: 'Turniri',
    'All tournaments': 'Svi turniri',
    'Practice / no tournament': 'Trening / bez turnira',
    'No date': 'Bez datuma',
    '{0} speeches': n => '{0} ' + plural(n, 'govor', 'govora', 'govora'),
    'Back to {0}': 'Nazad: {0}',
    'Round {0}': 'Runda {0}',
    'No round': 'Bez runde',
    Round: 'Runda',
    Result: 'Plasman',
    'Tournament date': 'Datum turnira',
    'Speaker points': 'Govornički poeni',
    '{0} points': n => '{0} ' + plural(n, 'poen', 'poena', 'poena'),
    '1st place': '1. mesto',
    '2nd place': '2. mesto',
    '3rd place': '3. mesto',
    '4th place': '4. mesto',
    Advanced: 'Prolaz dalje',
    Eliminated: 'Ispadanje',
    'Choose the round first.': 'Prvo izaberi rundu.',
    'No speeches yet. Upload a recording in the Upload speech tab.':
      'Još nema govora. Snimak se dodaje na kartici Dodaj govor.',
    'Edit details': 'Izmeni podatke',
    'Edit transcript': 'Izmeni transkript',
    'Self-study notes': 'Beleške za samostalni rad',
    'No self-study notes yet.': 'Još nema beležaka za samostalni rad.',
    'Write notes': 'Napiši beleške',
    'Edit notes': 'Izmeni beleške',
    'Coach feedback': 'Komentar trenera',
    'No coach feedback yet.': 'Trener još nije ostavio komentar.',
    'Write feedback': 'Napiši komentar',
    'Edit feedback': 'Izmeni komentar',
    'Details of the speech': 'Podaci o govoru',
    'All optional. You can add or change them later.': 'Nije obavezno. Možeš ih dodati ili promeniti i kasnije.',
    'Uploaded. The transcript is usually ready within a few minutes.':
      'Snimak je poslat. Transkript je obično gotov za nekoliko minuta.',

    // Control panel
    'Control panel': 'Kontrolna tabla',
    People: 'Ljudi',
    'Choose…': 'Izaberi…',
    'First speaker': 'Prvi govornik',
    'Second speaker': 'Drugi govornik',
    Done: 'Gotovo',
    'Edit person': 'Izmeni osobu',
    'Add person': 'Dodaj osobu',
    Role: 'Uloga',
    Name: 'Ime',
    None: 'Nema',
    '(not confirmed)': '(nije potvrđeno)',
    'Email: {0}\nTemporary password: {1}\n\nGive these to {2}. The password is shown only once, and they choose their own when they sign in.':
      'Imejl: {0}\nPrivremena lozinka: {1}\n\nOve podatke daj osobi: {2}. Lozinka se prikazuje samo jednom, a pri prvoj prijavi se bira nova.',
    'No teams yet. Each team has one coach and two speakers.':
      'Još nema timova. Svaki tim ima jednog trenera i dva govornika.',
    'Add a coach and two speakers below, then create a team.':
      'Prvo ispod dodaj trenera i dva govornika, pa napravi tim.',
    'Email is on.': 'Imejl je uključen.',
    'Default skills': 'Podrazumevane veštine',
    'Add default skill': 'Dodaj podrazumevanu veštinu',
    'Edit default skill': 'Izmeni podrazumevanu veštinu',
    'Delete default skill?': 'Obrisati podrazumevanu veštinu?',
    'Every new team starts with these skills, in this order. Coaches can then change them in their own team. Changing this list does not change teams that already exist.':
      'Svaki novi tim dobija ove veštine, ovim redom. Treneri ih posle mogu menjati u svom timu. Izmene ove liste ne menjaju timove koji već postoje.',
    'No default skills yet. New teams start without skills.':
      'Još nema podrazumevanih veština. Novi timovi počinju bez veština.',
    'Move up': 'Pomeri gore',
    'Move down': 'Pomeri dole',
    'Move up {0}': 'Pomeri gore: {0}',
    'Move down {0}': 'Pomeri dole: {0}',
    '"{0}" will no longer be added to new teams. Teams that already have it keep it.':
      'Veština „{0}“ se više neće dodavati novim timovima. Timovi koji je već imaju zadržavaju je.',
    'A copy of the whole database is saved on this server every day. Download one now and then and keep it somewhere else, in case the server is lost. It holds accounts, progress and transcripts, so keep it private.':
      'Kopija cele baze se svakog dana čuva na ovom serveru. S vremena na vreme preuzmi jednu i sačuvaj je negde drugde, za slučaj da se server izgubi. U njoj su nalozi, napredak i transkripti, pa je čuvaj privatno.',
    'Download backup': 'Preuzmi rezervnu kopiju',
    'Send me a test email': 'Pošalji mi probni imejl',
    'Sent to {0}.': 'Poslato na {0}.',
    'Email is off, so people cannot reset their own password. The README explains how to turn it on.':
      'Imejl je isključen, pa ljudi ne mogu sami da promene zaboravljenu lozinku. Uputstvo je u fajlu [[README]].',
    'Reset password': 'Nova lozinka',
    'Reset password?': 'Postaviti novu lozinku?',
    '{0} will be signed out and get a new temporary password.':
      'Nalog {0} biće odjavljen i dobiće novu privremenu lozinku.',
    '{0} will be signed out and get a new temporary password. Their Google account will be disconnected. They can connect it again with the new password.':
      'Nalog {0} biće odjavljen i dobiće novu privremenu lozinku. Veza sa [[Google]] nalogom biće prekinuta i može ponovo da se uspostavi uz novu lozinku.',
    'Delete person?': 'Obrisati osobu?',
    'The account of {0} and their levels, speeches, comments and completion dates will be deleted. This cannot be undone.':
      'Nalog {0} biće obrisan, zajedno sa nivoima, govorima, komentarima i datumima. Ovo ne može da se poništi.',
    'For each speaker, type their email, or start typing a name and pick it from the list.':
      'Za svakog govornika upiši imejl ili počni da kucaš ime i izaberi ga sa liste.',
    'Made by D. B. M.': 'Izrada: [[D. B. M.]]',
    'Version number: {0}': 'Broj verzije: {0}',
    // Profile
    'Your profile': 'Tvoj profil',
    'Email: {0}': 'Imejl: {0}',
    'Save name': 'Sačuvaj ime',
    'Name saved.': 'Ime je sačuvano.',
    'Changing it signs you out on your other devices.': 'Promena lozinke te odjavljuje na ostalim uređajima.',
    'You signed up with Google, so this account has no password yet. With one, you can also sign in with your email.':
      'Nalog je napravljen preko [[Google]] naloga, pa još nema lozinku. Sa lozinkom možeš da se prijaviš i imejlom.',
    'Set a password': 'Postavi lozinku',
    'Password set.': 'Lozinka je postavljena.',
    'Google account': '[[Google]] nalog',
    'Connected. You can sign in with Google.': 'Povezan. Možeš da se prijaviš preko [[Google]] naloga.',
    'Set a password above before you disconnect Google.':
      'Postavi lozinku iznad pre nego što prekineš vezu sa [[Google]] nalogom.',
    'Disconnect Google': 'Prekini vezu sa [[Google]] nalogom',
    'Google is disconnected. Sign in with your email and password.':
      'Veza sa [[Google]] nalogom je prekinuta. Prijavljuj se imejlom i lozinkom.',
    'Not connected. Use the Google account with the email {0}.':
      'Nije povezan. Koristi [[Google]] nalog sa adresom {0}.',
    'Your Google account is connected. You can now sign in with Google too.':
      'Tvoj [[Google]] nalog je povezan. Sada možeš da se prijaviš i preko njega.',
    'Use the Google account with the same email as this account.':
      'Koristi [[Google]] nalog sa istom imejl adresom kao ovaj nalog.',
    'That Google account is already connected to a different account.':
      'Taj [[Google]] nalog je već povezan sa drugim nalogom.',
    'Connecting Google did not work. Try again.': 'Povezivanje sa [[Google]] nalogom nije uspelo. Pokušaj ponovo.',
    'An email the day before something is due.': 'Imejl dan pre roka.',
    'On. Reminders go to {0}.': 'Uključeno. Podsetnici stižu na {0}.',
    'On. Reminders start once you confirm {0}.': 'Uključeno. Podsetnici počinju kada potvrdiš adresu {0}.',
    'Off.': 'Isključeno.',
    'Turn on': 'Uključi',
    'Turn off': 'Isključi',
    'Google Calendar': '[[Google Calendar]]',
    'Connect Google Calendar': 'Poveži [[Google Calendar]]',
    "Your teams' due dates that are not done by both speakers, and their planned tournaments.":
      'Rokovi tvojih timova koje oba govornika još nisu završila, i njihovi planirani turniri.',
    'Your due dates that you have not ticked off, and your planned tournaments.':
      'Tvoji rokovi koje još nisi označio/la, i tvoji planirani turniri.',
    'Google Calendar updates it by itself, usually every few hours, so changes show up there later.':
      '[[Google Calendar]] ga sam osvežava, obično na nekoliko sati, pa se promene tamo vide kasnije.',
    'Calendar link made. Now add it to Google Calendar.':
      'Link kalendara je napravljen. Sada ga dodaj u [[Google Calendar]].',
    'Add to Google Calendar': 'Dodaj u [[Google Calendar]]',
    'Calendar link, for other calendar apps': 'Link kalendara, za druge aplikacije za kalendar',
    'Link copied.': 'Link je kopiran.',
    'Anyone with this link can see these events. Turning it off stops the link from working; remove the calendar in Google Calendar too.':
      'Ko god ima ovaj link vidi ove događaje. Isključivanje prekida link; ukloni kalendar i iz [[Google Calendar]]-a.',
    'Turn off the calendar link': 'Isključi link kalendara',
    'The calendar link is turned off.': 'Link kalendara je isključen.',
    'Debate to watch: {0}': 'Debata za gledanje: {0}',
    'Learning material: {0}': 'Materijal za učenje: {0}',
    'Only speakers and coaches have a calendar to add.': 'Samo govornici i treneri imaju kalendar za dodavanje.',
    'Privacy policy': 'Politika privatnosti',
    'Terms of service': 'Uslovi korišćenja',
    'Back to Debate tracker': 'Nazad na [[Debate tracker]]',

    // Emails
    'Confirm your email for Debate tracker': 'Potvrdi imejl za [[Debate tracker]]',
    'Reset your Debate tracker password': 'Nova lozinka za [[Debate tracker]]',
    'Hi {0},\n\nOpen this link to confirm that this is your email address:\n\n{1}\n\nIt works for 3 days. If you did not create an account on Debate tracker, ignore this email and do not open the link.\n':
      'Zdravo, {0},\n\notvori ovaj link da potvrdiš da je ovo tvoja imejl adresa:\n\n{1}\n\nLink važi 3 dana. Ako nalog na sajtu [[Debate tracker]] nije tvoj, zanemari ovu poruku i ne otvaraj link.\n',
    'Hi {0},\n\nOpen this link to choose a new password:\n\n{1}\n\nIt works once, for 1 hour. If you did not ask for this, ignore this email. Your password stays the same.\n':
      'Zdravo, {0},\n\notvori ovaj link da izabereš novu lozinku:\n\n{1}\n\nLink važi jednom, u narednih sat vremena. Ako nova lozinka nije zatražena sa tvoje strane, zanemari ovu poruku. Lozinka ostaje ista.\n',
    'Test from Debate tracker': 'Proba sa sajta [[Debate tracker]]',
    'Email works. Password resets, confirmations and reminders can be sent.\n':
      'Imejl radi. Nove lozinke, potvrde i podsetnici mogu da se šalju.\n',
    'Due today on Debate tracker': 'Rok je danas, [[Debate tracker]]',
    'Due tomorrow on Debate tracker': 'Rok je sutra, [[Debate tracker]]',
    '{0} things due soon on Debate tracker': 'Uskoro ističu rokovi ({0}), [[Debate tracker]]',
    'Hi {0},\n\nStill to do:\n\n{1}\n\nTick them off when you are done: {2}\n\nTo stop these emails, open the site and choose Email reminders.\n':
      'Zdravo, {0},\n\nostalo je:\n\n{1}\n\nŠtikliraj kada završiš: {2}\n\nAko ne želiš ove poruke, otvori sajt i izaberi Podsetnici.\n',
    // Calendar
    Calendar: 'Kalendar',
    Month: 'Mesec',
    Year: 'Godina',
    'Whose events': 'Čiji događaji',
    'Both speakers': 'Oba govornika',
    'Previous month': 'Prethodni mesec',
    'Next month': 'Sledeći mesec',
    Today: 'Danas',
    'Add planned tournament': 'Dodaj planirani turnir',
    'Edit planned tournament': 'Izmeni planirani turnir',
    'Delete planned tournament?': 'Obrisati planirani turnir?',
    '"{0}" will be deleted from the calendar of {1}.': '„{0}“ će biti obrisan iz kalendara: {1}.',
    '"{0}" will be deleted from both your calendars.': '„{0}“ će biti obrisan iz oba vaša kalendara.',
    '"{0}" will be deleted from your calendar.': '„{0}“ će biti obrisan iz tvog kalendara.',
    '"{0}" will be deleted from your partner\'s calendar.': '„{0}“ će biti obrisan iz kalendara tvog partnera.',
    Legend: 'Legenda',
    'Show legend': 'Prikaži legendu',
    'Hide legend': 'Sakrij legendu',
    '1 kind of event is hidden.': 'Jedna vrsta događaja je sakrivena.',
    '{0} kinds of events are hidden.': n =>
      '{0} ' +
      plural(n, 'vrsta događaja je sakrivena.', 'vrste događaja su sakrivene.', 'vrsta događaja je sakriveno.'),
    'Choose a day to see what is on it.': 'Izaberi dan da vidiš šta je tada bilo.',
    'Nothing on this day.': 'Ovog dana nema ničega.',
    'Also saved as {0}': 'Sačuvano i kao: {0}',
    '1 recorded speech': '1 snimljen govor',
    '{0} recorded speeches': n => '{0} ' + plural(n, 'snimljen govor', 'snimljena govora', 'snimljenih govora'),
    'Tournament: recorded speeches and Debate Directory': 'Turnir: snimljeni govori i [[Debate Directory]]',
    'Tournament: recorded speeches only': 'Turnir: samo snimljeni govori',
    'Tournament: Debate Directory only': 'Turnir: samo [[Debate Directory]]',
    'Planned tournament': 'Planirani turnir',
    'Practice speech': 'Govor sa treninga',
    'Assignment due': 'Rok za zadatak',
    'Assignment completed': 'Završen zadatak',
    'Skill level went up': 'Nivo veštine je porastao',
    'Skill level went down': 'Nivo veštine je opao',
    'Debate to watch, due': 'Debata za gledanje, rok',
    'Learning material, due': 'Materijal za učenje, rok',
    'Watched by {0}': 'Odgledano: {0}',
    'Completed by {0}': 'Završeno: {0}',
    'First day': 'Prvi dan',
    'Last day (optional)': 'Poslednji dan (nije obavezno)',
    'Also add it for the other speaker': 'Dodaj i drugom govorniku',
    "Also add it to my partner's calendar": 'Dodaj i u kalendar partnera',
  };

  // Messages from the server. They arrive in English and are translated on the page.
  const ERRORS = {
    'You do not have permission to do that.': 'Nemaš dozvolu za to.',
    'Not found. It may have been deleted.': 'Nije pronađeno. Možda je obrisano.',
    'Not found.': 'Nije pronađeno.',
    '{0} is not valid.': 'Polje „{0}“ nije ispravno.',
    '{0} is required.': 'Popuni polje „{0}“.',
    '{0} is too long ({1} characters at most).': 'Polje „{0}“ je predugačko (najviše {1} znakova).',
    'Enter a valid web link.': 'Unesi ispravan link.',
    'Enter a YouTube link.': 'Unesi [[YouTube]] link.',
    'The date is not valid.': 'Datum nije ispravan.',
    'The new password needs at least 10 characters.': 'Nova lozinka mora da ima najmanje 10 znakova.',
    'The new password is too long.': 'Nova lozinka je predugačka.',
    'Enter a valid email address.': 'Unesi ispravnu imejl adresu.',
    'Choose a role.': 'Izaberi ulogu.',
    'Choose a person or team from the list.': 'Izaberi osobu ili tim sa liste.',
    'This link has expired or was already used. Ask for a new one.':
      'Link je istekao ili je već iskorišćen. Zatraži novi.',
    'This Google sign-in has expired. Start again.': 'Prijava preko [[Google]] naloga je istekla. Počni ponovo.',
    'Name or link': 'Ime ili link',
    'Enter a name, or a link such as debatedirectory.com/debaters/123/name.':
      'Unesi ime ili link kao što je [[debatedirectory.com/debaters/123/name]].',
    'The transcription stopped unexpectedly. Upload the recording again, or ask an admin to check the server log.':
      'Pretvaranje u tekst je neočekivano prekinuto. Pošalji snimak ponovo ili zamoli administratora da proveri serverski dnevnik.',
    'Choose at least one team.': 'Izaberi bar jedan tim.',
    'Choose two different speakers.': 'Izaberi dva različita govornika.',
    'The coach must have the coach or admin role.': 'Trener mora da ima ulogu trenera ili administratora.',
    'Both speakers must have the speaker role.': 'Oba govornika moraju da imaju ulogu govornika.',
    'This coach already has a team with that name.': 'Ovaj trener već ima tim sa tim imenom.',
    'Too many emails without an account. Try again in 15 minutes.':
      'Previše imejlova bez naloga. Pokušaj ponovo za 15 minuta.',
    'No speaker account uses {0}. Ask them to sign up as a speaker first.':
      'Nijedan nalog govornika nema adresu {0}. Neka učenik prvo napravi nalog govornika.',
    '{0} is not confirmed yet. Ask them to open the link in the email they got, or to sign in and ask for a new one.':
      'Adresa {0} još nije potvrđena. Neka učenik otvori link iz imejla ili se prijavi i zatraži novi.',
    'An account with that email already exists.': 'Nalog sa tim imejlom već postoji.',
    'That email is already connected to a different Google account. Ask an admin for help.':
      'Taj imejl je već povezan sa drugim [[Google]] nalogom. Obrati se administratoru.',
    'Too many wrong passwords. Try again in 15 minutes.': 'Previše pogrešnih lozinki. Pokušaj ponovo za 15 minuta.',
    'Wrong password.': 'Pogrešna lozinka.',
    'Choose speaker or coach.': 'Izaberi govornika ili trenera.',
    'Too many new accounts from this network. Try again in 15 minutes.':
      'Previše novih naloga sa ove mreže. Pokušaj ponovo za 15 minuta.',
    'This site cannot send email. Ask an admin to reset your password.':
      'Ovaj sajt ne može da šalje imejl. Zamoli administratora za novu lozinku.',
    'Too many requests. Try again in 15 minutes.': 'Previše zahteva. Pokušaj ponovo za 15 minuta.',
    'This site cannot send email to you.': 'Ovaj sajt ne može da ti pošalje imejl.',
    'Several links were sent already. Check your spam folder, or try again in 15 minutes.':
      'Već je poslato nekoliko linkova. Proveri neželjenu poštu ili pokušaj ponovo za 15 minuta.',
    'Wrong email or password.': 'Pogrešan imejl ili lozinka.',
    'The current password is wrong.': 'Trenutna lozinka je pogrešna.',
    'Set a password before you disconnect Google.': 'Postavi lozinku pre nego što prekineš vezu sa [[Google]] nalogom.',
    'Choose a password different from the current one.': 'Izaberi lozinku koja se razlikuje od trenutne.',
    'Unknown kind of item.': 'Nepoznata vrsta stavke.',
    'There is already a default skill with that name.': 'Već postoji podrazumevana veština sa tim imenom.',
    'There are too many default skills.': 'Ima previše podrazumevanih veština.',
    'The level must be from 1 to 10.': 'Nivo mora da bude od 1 do 10.',
    'Transcription is not set up on this server.': 'Pretvaranje govora u tekst nije podešeno na ovom serveru.',
    'Choose a language.': 'Izaberi jezik.',
    'There are already {0} recordings waiting. Try again when one is finished.':
      'Broj snimaka koji već čekaju: {0}. Pokušaj ponovo kada jedan bude gotov.',
    'This speech already has a recording.': 'Ovaj govor već ima snimak.',
    'This file is empty.': 'Fajl je prazan.',
    'This speech has no transcript yet.': 'Ovaj govor još nema transkript.',
    'That paragraph is not there any more. Reload the page.': 'Taj pasus više ne postoji. Osveži stranicu.',
    'This speech has too many comments.': 'Ovaj govor ima previše komentara.',
    'This is the only admin. Make someone else an admin first.':
      'Ovo je jedini administrator. Prvo dodeli tu ulogu još nekome.',
    'Replace this person in their teams first: {0}.': 'Prvo zameni ovu osobu u timovima: {0}.',
    'You cannot delete your own account.': 'Ne možeš da obrišeš sopstveni nalog.',
    'Email is not set up. The README explains how.': 'Imejl nije podešen. Uputstvo je u fajlu [[README]].',
    'It did not work. {0}': 'Nije uspelo. {0}',
    'That is too much text.': 'Tekst je predugačak.',
    'The request was not valid.': 'Zahtev nije ispravan.',
    'Sign in to continue.': 'Prijavi se da nastaviš.',
    'Choose a new password first.': 'Prvo izaberi novu lozinku.',
    'Something went wrong on the server.': 'Došlo je do greške na serveru.',
    'The setting TRANSCRIBE_MODEL has an unknown model name. Ask an admin to correct it.':
      'Podešavanje [[TRANSCRIBE_MODEL]] sadrži nepoznato ime modela. Zamoli administratora da ga ispravi.',
    'The speech model could not be downloaded. Try again later, or ask an admin to check the server log.':
      'Model za prepoznavanje govora nije mogao da se preuzme. Pokušaj kasnije ili zamoli administratora da proveri serverski dnevnik.',
    'The speech model could not be started. The server may have too little free memory. Ask an admin to check the server log.':
      'Model za prepoznavanje govora nije mogao da se pokrene. Server možda nema dovoljno slobodne memorije. Zamoli administratora da proveri serverski dnevnik.',
    'This file could not be read as audio or video.': 'Ovaj fajl nije mogao da se pročita kao audio ili video.',
    'This recording has no sound.': 'Ovaj snimak nema zvuka.',
    'This recording is longer than {0} minutes. Cut it to one speech.':
      'Snimak je duži od {0} minuta. Skrati ga na jedan govor.',
    'No speech was found in this recording.': 'U ovom snimku nije pronađen govor.',
    'Choose a round from the list.': 'Izaberi rundu sa liste.',
    'Choose the round before the result.': 'Prvo izaberi rundu, pa plasman.',
    'Choose a position from the list.': 'Izaberi poziciju sa liste.',
    'Choose a result from the list.': 'Izaberi plasman sa liste.',
    'Speaker points must be a whole number from 50 to 100.': 'Govornički poeni moraju biti ceo broj od 50 do 100.',
    'Choose a shorter time.': 'Izaberi kraći period.',
    'The last day cannot be before the first day.': 'Poslednji dan ne može biti pre prvog.',
    'A tournament can last 31 days at most.': 'Turnir može da traje najviše 31 dan.',
    'There are too many planned tournaments. Delete some old ones first.':
      'Ima previše planiranih turnira. Prvo obriši neke stare.',
  };
  Object.assign(SR, ERRORS);

  const PAIRS = { lj: 'љ', nj: 'њ', dž: 'џ' },
    ONE = Object.fromEntries(
      [...'abvgdđežzijklmnoprstćufhcčš'].map((c, i) => [c, [...'абвгдђежзијклмнопрстћуфхцчш'][i]]),
    );
  const upper = s => s !== s.toLowerCase();
  // A word where the two letters are separate sounds (injekcija, nadživeti) would need [[ ]] or other wording; none is used above
  const cyrillic = s =>
    s
      .split(/(\{\d\}|\[\[.*?\]\])/)
      .map((part, i) =>
        i % 2
          ? part
          : part.replace(/lj|nj|dž|[a-zčćđšž]/gi, c => {
              const l = c.toLowerCase(),
                x = PAIRS[l] || ONE[l];
              return !x ? c : upper(c[0]) ? x.toUpperCase() : x;
            }),
      )
      .join('');

  const LIST = ['en', 'sr-Latn', 'sr-Cyrl'];
  function text(lang, key, args = []) {
    let s = key;
    if (lang !== 'en' && Object.hasOwn(SR, key)) {
      s = SR[key];
      if (typeof s === 'function') s = s(...args);
      if (lang === 'sr-Cyrl') s = cyrillic(s);
      s = s.replace(/\[\[|\]\]/g, '');
    }
    return s.replace(/\{(\d)\}/g, (m, i) => (i in args ? String(args[i]) : m));
  }
  const patterns = Object.keys(ERRORS)
    .filter(k => k.includes('{0}'))
    .map(k => [
      k,
      new RegExp(
        '^' +
          k
            .split(/\{\d\}/)
            .map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .join('([\\s\\S]*)') +
          '$',
      ),
    ]);
  function error(lang, message) {
    if (Object.hasOwn(SR, message)) return text(lang, message);
    for (const [k, r] of patterns) {
      const m = r.exec(message);
      if (m)
        return text(
          lang,
          k,
          m.slice(1).map(a => (Object.hasOwn(SR, a) ? text(lang, a) : a)),
        );
    }
    return message;
  }
  if (typeof document === 'undefined') return { LIST, text, error, SR, cyrillic };

  /* ---------- on the page ---------- */
  const KEY = 'language',
    root = document.documentElement;
  const chosen = () => {
    try {
      const l = localStorage.getItem(KEY);
      return LIST.includes(l) ? l : null;
    } catch {
      return null;
    }
  };
  // First visit: Serbian if the browser is set to Serbian, otherwise English
  const first = () => {
    const l = (navigator.language || '').toLowerCase();
    return !/^s[rh]\b/.test(l) ? 'en' : l.includes('cyrl') ? 'sr-Cyrl' : 'sr-Latn';
  };
  let now = chosen() || first(),
    picked = !!chosen();
  root.lang = now;
  const t = (key, ...args) =>
    text(now, Array.isArray(key) ? key.reduce((s, part, i) => s + `{${i - 1}}` + part) : key, args);
  const svg = inner => `<svg viewBox="0 0 44 44" aria-hidden="true">${inner}</svg>`;
  // The three letters, drawn with the same square-cut strokes as the sign-in picture
  const C = y => `<path class="c" d="M28.4 ${y - 6.4}A9 9 0 1 0 28.4 ${y + 6.4}"/>`;
  const LETTERS = {
    en: ['English', svg(C(22))],
    'sr-Latn': ['Srpski (latinica)', svg(C(25) + '<path class="accent" d="M20 11.5L27 4.5"/>')],
    'sr-Cyrl': [
      'Српски (ћирилица)',
      svg(
        '<path class="stem" d="M15 6V34"/><path class="bar" d="M8 12.5H27"/><path class="arch" d="M15 25C15 17 29 16.5 29 25V34"/>',
      ),
    ],
  };
  function labels() {
    for (const e of document.querySelectorAll('[data-t]'))
      e.textContent = t(e.dataset.t, ...(e.dataset.a ? [e.dataset.a] : [])); // data-a fills in {0}, such as the version number
    for (const g of document.querySelectorAll('.lang')) {
      g.setAttribute('aria-label', t('Language'));
      for (const r of g.querySelectorAll('input')) r.checked = r.value === now;
    }
  }
  function set(l, hop) {
    if (!LIST.includes(l)) return;
    picked = true;
    try {
      localStorage.setItem(KEY, l);
    } catch {}
    if (l === now) return;
    const back = LIST.indexOf(l) < LIST.indexOf(now);
    now = l;
    root.lang = l;
    labels();
    if (hop)
      for (const g of document.querySelectorAll('.lang')) {
        g.classList.remove('go', 'back');
        void g.offsetWidth;
        g.classList.add('go');
        g.classList.toggle('back', back);
      }
    document.dispatchEvent(new Event('lang'));
  }
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.lang').forEach((g, n) => {
      g.setAttribute('role', 'radiogroup');
      g.innerHTML =
        '<i></i>' +
        LIST.map(
          l =>
            `<label title="${LETTERS[l][0]}"><input type="radio" name="lang-${n}" value="${l}"><span class="sr" lang="${l}">${LETTERS[l][0]}</span>${LETTERS[l][1]}</label>`,
        ).join('');
      g.addEventListener('change', e => set(e.target.value, true));
    });
    labels();
  });
  addEventListener('storage', e => {
    if (e.key === KEY && e.newValue) set(e.newValue);
  }); // the same site in another tab
  return {
    LIST,
    text,
    t,
    set,
    now: () => now,
    chosen: () => picked,
    error: m => error(now, m),
    locale: () => ({ en: 'en-GB', 'sr-Latn': 'sr-Latn-RS', 'sr-Cyrl': 'sr-Cyrl-RS' })[now],
  };
})();
if (typeof module !== 'undefined') module.exports = Lang;
