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
    Bold: 'Podebljano',
    'bold text': 'podebljan tekst',
    Italic: 'Kurziv',
    'italic text': 'tekst u kurzivu',
    Heading: 'Naslov',
    List: 'Spisak',
    'Numbered list': 'Numerisani spisak',
    Quote: 'Citat',
    'link text': 'tekst linka',
    Write: 'Piši',
    Preview: 'Pregled',
    'Nothing yet.': 'Još ništa.',
    Editor: 'Uređivač',
    Formatting: 'Oblikovanje',
    'No motions of your weak types match.': 'Nijedna teza tvojih slabijih vrsta ne odgovara.',
    'Debate Directory': '[[Debate Directory]]',
    'Team bank': 'Teze tima',
    'From your coach': 'Od trenera',
    'Team speeches': 'Govori tima',
    'My speeches': 'Moji govori',
    'Looking up your Debate Directory record…': 'Traže se tvoji rezultati na sajtu [[Debate Directory]]…',
    'Not available: no pupil in this team has a Debate Directory record with enough rounds per motion type. It gives a motion of a type the team scores below expectation in.':
      'Nije dostupno: nijedan učenik u ovom timu nema rezultate na sajtu [[Debate Directory]] sa dovoljno rundi po vrsti teze. Dugme daje tezu vrste u kojoj tim postiže manje od očekivanog.',
    'Not available: it needs your Debate Directory record (see Competition record), with at least 5 rounds in a motion type. It gives a motion of a type you score below expectation in.':
      'Nije dostupno: potrebni su tvoji rezultati na sajtu [[Debate Directory]] (vidi Takmičenja), sa bar 5 rundi u nekoj vrsti teze. Dugme daje tezu vrste u kojoj postižeš manje od očekivanog.',
    'Not available: on Debate Directory, the team scores at or above expectation in every motion type.':
      'Nije dostupno: na sajtu [[Debate Directory]] tim u svakoj vrsti teze postiže očekivano ili više.',
    'Not available: on Debate Directory, you score at or above expectation in every motion type.':
      'Nije dostupno: na sajtu [[Debate Directory]] u svakoj vrsti teze postižeš očekivano ili više.',
    "A motion of a type where the team's pupils score below expectation on Debate Directory, on average: {0}. It picks from the motions shown.":
      'Teza vrste u kojoj učenici ovog tima na sajtu [[Debate Directory]] u proseku postižu manje od očekivanog: {0}. Bira se među prikazanim tezama.',
    'A motion of a type where you score below expectation on Debate Directory: {0}. It picks from the motions shown.':
      'Teza vrste u kojoj na sajtu [[Debate Directory]] postižeš manje od očekivanog: {0}. Bira se među prikazanim tezama.',
    'debatedata.io (not available yet)': '[[debatedata.io]] (još nije dostupno)',
    'Motions from tournaments on Debate Directory, newest first. The list is downloaded again about once a week.':
      'Teze sa turnira na sajtu [[Debate Directory]], najnovije prve. Spisak se preuzima ponovo otprilike jednom nedeljno.',
    "Motions from the speeches of this team's pupils.": 'Teze iz govora učenika ovog tima.',
    'Motions from your own speeches.': 'Teze iz tvojih govora.',
    Origin: 'Poreklo',
    'Motion type': 'Vrsta teze',
    'All motion types': 'Sve vrste teza',
    'Tough motion': 'Teška teza',
    'Debate Directory is turned off on this site.': '[[Debate Directory]] je isključen na ovom sajtu.',
    "Debate Directory's motions could not be downloaded. Try again later.":
      'Teze sa sajta [[Debate Directory]] nisu mogle da se preuzmu. Pokušaj kasnije.',
    "Downloading Debate Directory's motions. The first time takes up to a minute.":
      'Preuzimaju se teze sa sajta [[Debate Directory]]. Prvi put traje do jednog minuta.',
    'No speech in this team has a motion yet.': 'Nijedan govor u ovom timu još nema tezu.',
    "None of your speeches has a motion yet. Add it in the speech's details.":
      'Nijedan tvoj govor još nema tezu. Dodaj je u detaljima govora.',
    '{0} motions': n => '{0} ' + plural(n, 'teza', 'teze', 'teza'),
    'Added by {0}': 'Dodao/la: {0}',
    'Files from your coach and your group. Files you add are seen at once, with your name, by everyone in the group and your coach.':
      'Fajlovi od trenera i grupe. Fajlove koje dodaš odmah vide svi u grupi i trener, sa tvojim imenom.',
    'Files from your coach and your team. Files you add are seen at once by your team and your coach.':
      'Fajlovi od trenera i tima. Fajlove koje dodaš odmah vide tvoj tim i trener.',
    'Discard changes': 'Odbaci izmene',
    'Saved.': 'Sačuvano.',
    'Shared files show on the shared page of whoever added them.':
      'Podeljeni fajlovi se prikazuju na stranici deljenja osobe koja ih je dodala.',
    'Files that this speaker shares.': 'Fajlovi koje ovaj govornik deli.',
    'Only Markdown and text files can be edited.': 'Mogu da se menjaju samo Markdown i tekstualni fajlovi.',
    'Delete your account?': 'Obrisati nalog?',
    'Your password': 'Tvoja lozinka',
    'Your email address': 'Tvoja imejl adresa',
    'Delete account': 'Obriši nalog',
    'Delete account ({0})': 'Obriši nalog ({0})',
    'Your account was deleted.': 'Tvoj nalog je obrisan.',
    'This cannot be undone. Your account goes, with your speeches, notes and comments, and every team and group you coach, with its debates, materials, files and motions. Your pupils keep their own speeches and records.':
      'Ovo se ne može poništiti. Briše se tvoj nalog, sa tvojim govorima, beleškama i komentarima, i svaki tim i grupa koje treniraš, sa debatama, materijalima, fajlovima i tezama. Tvoji učenici zadržavaju svoje govore i rezultate.',
    'This cannot be undone. Your account goes, with your speeches, notes, comments, completed work, skill levels, planned tournaments and records. You leave your teams; a team with nobody left in it is deleted.':
      'Ovo se ne može poništiti. Briše se tvoj nalog, sa tvojim govorima, beleškama, komentarima, završenim zadacima, nivoima veština, planiranim turnirima i rezultatima. Izlaziš iz svojih timova; tim u kome niko ne ostane se briše.',
    'Deletes your account and the teams and groups you coach, for good.':
      'Trajno briše tvoj nalog i timove i grupe koje treniraš.',
    'Deletes your account and everything in it, for good.': 'Trajno briše tvoj nalog i sve u njemu.',
    'The password is wrong.': 'Lozinka nije tačna.',
    'Type the email address of your account.': 'Upiši imejl adresu svog naloga.',
    'You are the only admin. Make someone else an admin first.':
      'Ti si jedini administrator. Prvo postavi nekog drugog za administratora.',
    'Tab order': 'Redosled kartica',
    'The order of the tabs on every team and group page, for everyone. Upload speech always comes first.':
      'Redosled kartica na stranici svakog tima i grupe, za sve korisnike. Dodaj govor je uvek prvi.',
    Tab: 'Kartica',
    'POI: {0}': 'Pitanje ([[POI]]): {0}',
    'Move to today': 'Idi na danas',
    'Earlier tabs': 'Prethodne kartice',
    'More tabs': 'Još kartica',
    'Choose one of the files from the list.': 'Izaberi jedan od fajlova sa spiska.',
    'Link or local material name': 'Link ili naziv materijala sa sajta',
    'Open file': 'Otvori fajl',
    '{0} spoken': 'Govoreno {0}',
    Clock: 'Sat',
    'Count up': 'Broji unapred',
    'Count down': 'Broji unazad',
    'No team yet': 'Još nema tima',
    'Give your coach the email you signed up with: {0}. Your team shows up here once they add you.':
      'Daj treneru imejl sa kojim je napravljen nalog: {0}. Tim će se pojaviti ovde kada te trener doda.',
    'Edit team': 'Izmeni tim',
    'Delete team': 'Obriši tim',
    'Delete team?': 'Obrisati tim?',
    'Team name': 'Ime tima',
    'If you replace a pupil, they lose access to this team. Their progress comes back if you add them again.':
      'Ako zameniš učenika, on gubi pristup ovom timu. Njegov napredak se vraća ako ga ponovo dodaš.',
    '"{0}" and all its skills, debates, materials, motions, reference files and progress will be deleted. The speakers keep their accounts and speeches. This cannot be undone.':
      'Biće obrisan tim „{0}“ sa svim veštinama, debatama, materijalima, tezama, literaturom i napretkom. Govornici zadržavaju naloge i govore. Ovo ne može da se poništi.',
    '(you)': '(ti)',
    You: 'Ti',
    Partner: 'Partner',
    you: 'ti',
    'your partner': 'partner',
    and: 'i',
    Speakers: 'Govornici',
    View: 'Prikaz',
    Training: 'Trening',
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
    'Delete speech?': 'Obrisati govor?',
    'Recordings are transcribed on this server and then deleted. Your team can read the transcripts and leave feedback.':
      'Snimci se na ovom serveru pretvaraju u tekst, a zatim brišu. Tvoj tim može da čita transkripte i ostavlja komentare.',
    'Transcription is not set up on this server yet.': 'Pretvaranje govora u tekst još nije podešeno na ovom serveru.',
    'The README explains how.': 'Uputstvo je u fajlu [[README]].',
    'Uploading…': 'Slanje…',
    'Waiting to be transcribed…': 'Čeka na red…',
    'Transcribing… {0}%': 'Pretvaranje u tekst… {0}%',
    '{0} long, {1} words': (d, n) => 'trajanje {0}, {1} ' + plural(n, 'reč', 'reči', 'reči'),
    '{0} words per minute': n => '{0} ' + plural(n, 'reč', 'reči', 'reči') + ' u minutu',
    '1 comment': '1 komentar',
    '{0} comments': n => '{0} ' + plural(n, 'komentar', 'komentara', 'komentara'),
    Transcript: 'Transkript',
    'Copy transcript': 'Kopiraj transkript',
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
    'Language spoken': 'Jezik govora',
    'Detect automatically': 'Prepoznaj automatski',
    'Choose a recording.': 'Izaberi snimak.',
    'This file is larger than 200 MB. Use an audio file instead of a video.':
      'Fajl je veći od 200 [[MB]]. Umesto videa koristi audio snimak.',
    Upload: 'Pošalji',
    'The server refused this file because it is too large.': 'Server je odbio fajl jer je prevelik.',
    'The upload was interrupted. Try again.': 'Slanje je prekinuto. Pokušaj ponovo.',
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
    '1 speech': '1 govor',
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
    Done: 'Gotovo',
    'Edit person': 'Izmeni osobu',
    'Add person': 'Dodaj osobu',
    Role: 'Uloga',
    Name: 'Ime',
    None: 'Nema',
    '(not confirmed)': '(nije potvrđeno)',
    'Email: {0}\nTemporary password: {1}\n\nGive these to {2}. The password is shown only once, and they choose their own when they sign in.':
      'Imejl: {0}\nPrivremena lozinka: {1}\n\nOve podatke daj osobi: {2}. Lozinka se prikazuje samo jednom, a pri prvoj prijavi se bira nova.',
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
    'Your due dates that you have not ticked off, and your planned tournaments.':
      'Tvoji rokovi koje još nisi označio/la, i tvoji planirani turniri.',
    'Google Calendar updates it by itself, usually every few hours, so changes show up there later.':
      '[[Google Calendar]] ga sam osvežava, obično na nekoliko sati, pa se promene tamo vide kasnije.',
    'Calendar link made. Now add it to Google Calendar.':
      'Link kalendara je napravljen. Sada ga dodaj u [[Google Calendar]].',
    'Add to Google Calendar': 'Dodaj u [[Google Calendar]]',
    'Calendar link, for other calendar apps': 'Link kalendara, za druge aplikacije za kalendar',
    'Copy link': 'Kopiraj link',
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

    // Teams of 1 to 5 speakers, and groups of 5 to 30 students (version 1.23)
    'Create team or group': 'Napravi tim ili grupu',
    'Edit group': 'Izmeni grupu',
    'Delete group': 'Obriši grupu',
    'Delete group?': 'Obrisati grupu?',
    Kind: 'Vrsta',
    'Group name': 'Ime grupe',
    'Team: 1 to 5 speakers, with skills': 'Tim: od 1 do 5 govornika, sa veštinama',
    'Group: 5 to 30 students, without skills': 'Grupa: od 5 do 30 učenika, bez veština',
    "Pupils' emails, one per line": 'Imejlovi učenika, jedan po redu',
    'Each pupil needs a speaker account first. A team has 1 to 5 speakers, for formats from Lincoln-Douglas to World Schools. A group has 5 to 30 students who all get the same debates, materials and reference files.':
      'Svaki učenik prvo mora da ima nalog govornika. Tim ima od 1 do 5 govornika, za formate od [[Lincoln-Douglas]] do [[World Schools]]. Grupa ima od 5 do 30 učenika koji svi dobijaju iste debate, materijale i literaturu.',
    'Ask your pupils to create speaker accounts. Then create a team (1 to 5 speakers) or a group (5 to 30 students) with their email addresses.':
      'Zamoli učenike da naprave naloge govornika. Zatim napravi tim (od 1 do 5 govornika) ili grupu (od 5 do 30 učenika) sa njihovim imejl adresama.',
    'Speakers, one per line': 'Govornici, jedan po redu',
    'Find a speaker to add': 'Pronađi govornika za dodavanje',
    "A team has 1 to 5 speakers, and a group 5 to 30 students. Type each speaker's email on its own line, or find them by name below.":
      'Tim ima od 1 do 5 govornika, a grupa od 5 do 30 učenika. Upiši imejl svakog govornika u poseban red ili ga pronađi po imenu ispod.',
    'No teams yet. Each team has one coach and 1 to 5 speakers; each group has one coach and 5 to 30 students.':
      'Još nema timova. Svaki tim ima jednog trenera i od 1 do 5 govornika; svaka grupa ima jednog trenera i od 5 do 30 učenika.',
    'Add a coach and at least one speaker below, then create a team.':
      'Dodaj trenera i bar jednog govornika ispod, pa napravi tim.',
    '(group)': '(grupa)',
    '{0} (group)': '{0} (grupa)',
    '{0} students': n => '{0} ' + plural(n, 'učenik', 'učenika', 'učenika'),
    Students: 'Učenici',
    Everyone: 'Svi',
    'Also add it for the other speakers': 'Dodaj i ostalim govornicima',
    "Also add it to my teammates' calendars": 'Dodaj i u kalendare ostalih iz tima',
    "Your teams' due dates that not every speaker has done, and their planned tournaments.":
      'Rokovi tvojih timova koje nisu završili svi govornici, i njihovi planirani turniri.',
    'Done by everyone': 'Svi završili',
    'Not done by everyone': 'Nisu svi završili',
    'By student': 'Po učenicima',
    'Done by {0} of {1}': 'Završilo: {0} od {1}',
    '{0} of {1} still to do': 'Još nije završilo: {0} od {1}',
    'Nothing finished yet.': 'Još ništa nije završeno.',
    'Nothing finished by everyone yet.': 'Još ništa nisu završili svi.',
    'No debates yet. Everyone here will see what you add.': 'Još nema debata. Svi ovde vide ono što dodaš.',
    'No materials yet. Everyone here will see what you add.': 'Još nema materijala. Svi ovde vide ono što dodaš.',
    'Add to these teams and groups': 'Dodaj ovim timovima i grupama',
    '"{0}" and the levels and notes for it will be deleted. This cannot be undone.':
      '„{0}“ biće obrisana, zajedno sa nivoima i beleškama za nju. Ovo se ne može poništiti.',
    '"{0}" and its completion dates will be deleted for everyone. This cannot be undone.':
      '„{0}“ biće obrisano, zajedno sa datumima završetka za sve. Ovo se ne može poništiti.',
    '"{0}" and all its debates, materials, motions, reference files and progress will be deleted. The students keep their accounts and speeches. This cannot be undone.':
      'Biće obrisana grupa „{0}“ sa svim debatama, materijalima, tezama, literaturom i napretkom. Učenici zadržavaju naloge i govore. Ovo ne može da se poništi.',

    // References: files from the coach (version 1.23)
    References: 'Literatura',
    'Add file': 'Dodaj fajl',
    'Edit file': 'Izmeni fajl',
    'Delete file?': 'Obrisati fajl?',
    '"{0}" will be deleted from this team\'s references. This cannot be undone.':
      '„{0}“ biće obrisan iz literature ovog tima. Ovo se ne može poništiti.',
    '"{0}" will be deleted from this group\'s references. This cannot be undone.':
      '„{0}“ biće obrisan iz literature ove grupe. Ovo se ne može poništiti.',
    'PDF, Markdown and text files for your pupils. You choose when each one appears: at once, from a date and time, once each pupil finishes a debate or material, or both.':
      '[[PDF]], [[Markdown]] i tekstualni fajlovi za tvoje učenike. Ti biraš kada se svaki pojavljuje: odmah, od određenog datuma i vremena, kada učenik završi debatu ili materijal, ili oboje.',
    'Files from your coach. New ones appear here when your coach has planned them.':
      'Fajlovi od trenera. Novi se pojavljuju ovde kada ih trener predvidi.',
    'No files yet. Pupils see each file only from the moment you choose.':
      'Još nema fajlova. Učenici vide svaki fajl tek od trenutka koji izabereš.',
    'No files yet.': 'Još nema fajlova.',
    '{0} KB': '{0} [[KB]]',
    '{0} MB': '{0} [[MB]]',
    'Appears on {0}. Nobody sees it yet.': 'Pojavljuje se {0}. Još ga niko ne vidi.',
    '{0} of {1} see it now.': 'Sada ga vidi: {0} od {1}.',
    'From {0}, each pupil sees it once they finish {1}.': 'Od {0}, svaki učenik ga vidi kada završi {1}.',
    'Each pupil sees it once they finish {0}.': 'Svaki učenik ga vidi kada završi {0}.',
    'Hidden: the debate or material it waited for was deleted. Edit it to choose when it appears.':
      'Skriveno: debata ili materijal koji je čekao je obrisan. Izmeni ga da izabereš kada se pojavljuje.',
    Open: 'Otvori',
    'Open {0}': 'Otvori: {0}',
    Read: 'Čitaj',
    'Read {0}': 'Čitaj: {0}',
    Close: 'Zatvori',
    'Close {0}': 'Zatvori: {0}',
    Download: 'Preuzmi',
    'Download {0}': 'Preuzmi: {0}',
    'Debate: {0}': 'Debata: {0}',
    'Material: {0}': 'Materijal: {0}',
    'No, only the time counts': 'Ne, važi samo vreme',
    'Choose a file to add.': 'Izaberi fajl za dodavanje.',
    'File (PDF, Markdown or text, up to 20 MB)': 'Fajl ([[PDF]], [[Markdown]] ili tekst, do 20 [[MB]])',
    'Title (optional)': 'Naslov (nije obavezno)',
    'Without one, the file name is used.': 'Bez naslova se koristi ime fajla.',
    'Description (optional)': 'Opis (nije obavezno)',
    'When pupils see it': 'Kada ga učenici vide',
    'From this date and time (optional)': 'Od ovog datuma i vremena (nije obavezno)',
    'Empty: from now.': 'Prazno: od sada.',
    'Only after they finish (optional)': 'Tek kada završe (nije obavezno)',
    'Each pupil sees the file once they tick off this debate or material.':
      'Svaki učenik vidi fajl kada označi ovu debatu ili materijal kao završen.',
    Title: 'Naslov',
    Description: 'Opis',
    Text: 'Tekst',

    // Sharing outside the team (version 1.24)
    'Only the team': 'Samo tim',
    'Anyone with the link': 'Svako ko ima link',
    'Only people signed in to this site, with the link': 'Samo prijavljeni na ovom sajtu, preko linka',
    'Also share it outside the team': 'Podeli i van tima',
    'Shared files show on your page of shared materials from their date and time. Waiting for a debate or material is only for pupils.':
      'Podeljeni fajlovi se pojavljuju na tvojoj stranici podeljenih materijala od svog datuma i vremena. Čekanje na debatu ili materijal važi samo za učenike.',
    'On your shared page, for anyone with the link.': 'Na tvojoj stranici za deljenje, za svakoga ko ima link.',
    'On your shared page, for people signed in to this site.':
      'Na tvojoj stranici za deljenje, za prijavljene na ovom sajtu.',
    'Shared materials': 'Podeljeni materijali',
    'Nothing shared yet. When you share a debate, material or reference file outside the team, it shows on your own page, and its link is here.':
      'Još ništa nije podeljeno. Kada podeliš debatu, materijal ili fajl iz literature van tima, pojavljuje se na tvojoj stranici, a njen link je ovde.',
    'Everything you share outside your teams is on this page. Send its link to whoever should see it.':
      'Sve što deliš van svojih timova je na ovoj stranici. Pošalji njen link onima koji treba da je vide.',
    'Open your page': 'Otvori svoju stranicu',
    'New link': 'Novi link',
    'Make a new link?': 'Napraviti novi link?',
    'The new link is ready. The old one no longer works.': 'Novi link je spreman. Stari više ne radi.',
    'The old link stops working. Send the new one to the people who should still see your shared materials.':
      'Stari link prestaje da radi. Pošalji novi onima koji i dalje treba da vide tvoje podeljene materijale.',
    'The old link stops working. Send the new one to the people who should still read the speech.':
      'Stari link prestaje da radi. Pošalji novi onima koji i dalje treba da čitaju govor.',
    'This is shared only with people signed in to this site.': 'Ovo je podeljeno samo sa prijavljenima na ovom sajtu.',
    'This link does not work. It may have been turned off or replaced.':
      'Ovaj link ne radi. Možda je isključen ili zamenjen novim.',
    'Shared speech': 'Podeljeni govor',
    'Leave a comment': 'Ostavi komentar',
    'Your name': 'Tvoje ime',
    'Your name and comment are shown to everyone who can read this speech.':
      'Tvoje ime i komentar vide svi koji mogu da čitaju ovaj govor.',
    'Your comment is added.': 'Komentar je dodat.',
    'Shared with people signed in to this site.': 'Podeljeno sa prijavljenima na ovom sajtu.',
    'Shared with anyone who has the link.': 'Podeljeno sa svima koji imaju link.',
    'You can also open it in your team.': 'Možeš ga otvoriti i u svom timu.',
    'Comments from visitors': 'Komentari posetilaca',
    'No comments yet.': 'Još nema komentara.',
    'Comments are turned off.': 'Komentari su isključeni.',
    'No comments from visitors yet.': 'Još nema komentara posetilaca.',
    guest: 'gost',
    'Shared by {0}': 'Deli: {0}',
    'Debates, materials and files that this coach shares.': 'Debate, materijali i fajlovi koje ovaj trener deli.',
    'Signing in shows {0} more.': 'Kada se prijaviš, videćeš još {0}.',
    'No debates shared.': 'Nema podeljenih debata.',
    'No materials shared.': 'Nema podeljenih materijala.',
    Files: 'Fajlovi',
    'No files shared.': 'Nema podeljenih fajlova.',
    'Not shared. Only the team and coaches read it.': 'Nije podeljeno. Čitaju ga samo tim i treneri.',
    'Shared: anyone with the link can read the details and the transcript.':
      'Podeljeno: svako ko ima link može da čita podatke i transkript.',
    'Shared: people signed in to this site who have the link can read the details and the transcript.':
      'Podeljeno: prijavljeni na ovom sajtu koji imaju link mogu da čitaju podatke i transkript.',
    'Visitors can comment.': 'Posetioci mogu da komentarišu.',
    'Visitors cannot comment.': 'Posetioci ne mogu da komentarišu.',
    'Change sharing': 'Promeni deljenje',
    Share: 'Podeli',
    'Share this speech': 'Podeli ovaj govor',
    'Who can read it': 'Ko može da ga čita',
    Off: 'Isključeno',
    'On: visitors can comment, also without an account': 'Uključeno: posetioci mogu da komentarišu, i bez naloga',
    "A shared speech shows its details and the transcript, never the notes or your team's comments. Only people with the link find it.":
      'Podeljeni govor prikazuje podatke i transkript, nikad beleške ni komentare tvog tima. Pronalaze ga samo oni koji imaju link.',

    // Speech timer (version 1.25). Role abbreviations (PM, LO, AC, CX…) stay the same in every language.
    Timer: 'Tajmer',
    'Speech timer': 'Tajmer za govore',
    Format: 'Format',
    'British Parliamentary': 'Britanski parlamentarni format',
    'World Schools': 'Format svetskih škola',
    'Asian Parliamentary': 'Azijski parlamentarni format',
    'Lincoln-Douglas': 'Linkoln-Daglas',
    'Public Forum': 'Javni forum',
    Custom: 'Po izboru',
    Minutes: 'Broj minuta',
    'Protected time in the first and last minute': 'Zaštićeno vreme u prvom i poslednjem minutu',
    'Mute bells': 'Utišaj zvona',
    'This browser cannot play the bells.': 'Ovaj pregledač ne može da pusti zvona.',
    'Speeches in this format': 'Govori u ovom formatu',
    '{0} left': 'Ostalo: {0}',
    '{0} over': 'Prekoračeno: {0}',
    'POIs allowed': 'Pitanja ([[POI]]) dozvoljena',
    'Protected time': 'Zaštićeno vreme',
    'No POIs in this speech': 'U ovom govoru nema pitanja ([[POI]])',
    'Grace period': 'Dodatno vreme',
    'Time is up': 'Vreme je isteklo',
    Start: 'Pokreni',
    Pause: 'Pauziraj',
    Reset: 'Vrati na početak',
    'Previous speech': 'Prethodni govor',
    'Next speech': 'Sledeći govor',
    'Prep time': 'Vreme za pripremu',
    'Start prep time: {0}': 'Pokreni vreme za pripremu: {0}',
    'Pause prep time: {0}': 'Pauziraj vreme za pripremu: {0}',
    'Reset prep time': 'Vrati vreme za pripremu',
    'One bell when protected time ends and when it starts again, two bells at the end of the speech, three bells when the 15 seconds of grace are over.':
      'Jedno zvono kada se zaštićeno vreme završi i kada ponovo počne, dva zvona na kraju govora, tri zvona kada isteknu i dodatnih 15 sekundi.',
    'Two bells at the end of the speech, three bells when the 15 seconds of grace are over.':
      'Dva zvona na kraju govora, tri zvona kada isteknu i dodatnih 15 sekundi.',
    'Keys: Space starts and pauses, N goes to the next speech, P to the previous one.':
      'Tasteri: razmaknica pokreće i pauzira, N vodi na sledeći govor, P na prethodni.',
    'First Proposition speaker': 'Prvi govornik propozicije',
    'First Opposition speaker': 'Prvi govornik opozicije',
    'Second Proposition speaker': 'Drugi govornik propozicije',
    'Second Opposition speaker': 'Drugi govornik opozicije',
    'Third Proposition speaker': 'Treći govornik propozicije',
    'Third Opposition speaker': 'Treći govornik opozicije',
    'Opposition reply': 'Replika opozicije',
    'Proposition reply': 'Replika propozicije',
    'Government reply': 'Replika vlade',
    Affirmative: 'Afirmacija',
    Negative: 'Negacija',
    'Affirmative constructive': 'Konstruktivni govor afirmacije',
    'Cross-examination': 'Unakrsno ispitivanje',
    'Negative constructive': 'Konstruktivni govor negacije',
    'First affirmative rebuttal': 'Prvo pobijanje afirmacije',
    'Negative rebuttal': 'Pobijanje negacije',
    'Second affirmative rebuttal': 'Drugo pobijanje afirmacije',
    Pro: 'Za',
    Con: 'Protiv',
    'Pro constructive': 'Konstruktivni govor strane za',
    'Con constructive': 'Konstruktivni govor strane protiv',
    Crossfire: 'Unakrsna razmena',
    'Pro rebuttal': 'Pobijanje strane za',
    'Con rebuttal': 'Pobijanje strane protiv',
    'Pro summary': 'Rezime strane za',
    'Con summary': 'Rezime strane protiv',
    'Grand crossfire': 'Velika unakrsna razmena',
    'Pro final focus': 'Završni fokus strane za',
    'Con final focus': 'Završni fokus strane protiv',
    Speech: 'Govor',
    // (end of speech timer)

    // Motion bank (version 1.26)
    Motions: 'Teze',
    'Add motion': 'Dodaj tezu',
    'Edit motion': 'Izmeni tezu',
    'Delete motion?': 'Obrisati tezu?',
    '"{0}" and its practised marks will be deleted. This cannot be undone.':
      'Teza „{0}“ i oznake vežbanja za nju biće obrisane. Ovo ne može da se poništi.',
    Import: 'Uvezi',
    'Import motions': 'Uvezi teze',
    'Motions, one per line': 'Teze, svaka u svom redu',
    'Paste up to {0} motions, one per line. They all get the same category, level and format. Empty lines, and motions already in the bank, are skipped.':
      'Nalepi do {0} teza, svaku u svom redu. Sve dobijaju istu kategoriju, nivo i format. Prazni redovi i teze koje su već u bazi se preskaču.',
    '{0} added.': 'Dodato: {0}.',
    '{0} added, {1} skipped as already there.': 'Dodato: {0}. Preskočeno jer već postoje: {1}.',
    'Info slide': 'Info slajd',
    'Info slide (optional)': 'Info slajd (nije obavezno)',
    Category: 'Kategorija',
    Level: 'Nivo',
    Source: 'Izvor',
    'Source, such as a tournament and round (optional)': 'Izvor, na primer turnir i runda (nije obavezno)',
    'All categories': 'Sve kategorije',
    'All levels': 'Svi nivoi',
    'All formats': 'Svi formati',
    'Any format': 'Bilo koji format',
    'Filter motions': 'Filtriraj teze',
    'Search motions': 'Pretraži teze',
    'Showing {0} of {1}': 'Prikazano: {0} od {1}',
    'Show more': 'Prikaži još',
    'Random motion': 'Nasumična teza',
    'Motion to prepare': 'Teza za pripremu',
    'Preparation time': 'Vreme za pripremu',
    '{0} minutes': n => '{0} ' + plural(n, 'minut', 'minuta', 'minuta'),
    Resume: 'Nastavi',
    'Time is up.': 'Vreme je isteklo.',
    Prepare: 'Pripremi',
    'Prepare {0}': 'Pripremi: {0}',
    'Marked as practised.': 'Označeno kao uvežbano.',
    'Marked as practised for {0}.': 'Označeno kao uvežbano: {0}.',
    'Practised {0}': 'Uvežbano {0}',
    'Not practised': 'Nije uvežbano',
    'Practised by {0} of {1}': 'Uvežbalo: {0} od {1}',
    'No motions match.': 'Nijedna teza ne odgovara.',
    'No motions yet. Add them one by one, or import a list.': 'Još nema teza. Dodaj ih jednu po jednu ili uvezi listu.',
    'No motions yet. Your coach adds them.': 'Još nema teza. Dodaje ih tvoj trener.',
    'Motions for practice, with their info slides. Everyone here sees them, and each pupil marks the ones they practised.':
      'Teze za vežbanje, sa info slajdovima. Svi ovde ih vide, a svaki učenik označava one koje je uvežbao.',
    'Motions from your coach. Pick one at random, prepare it against the clock, then mark it as practised.':
      'Teze od tvog trenera. Izaberi jednu nasumično, pripremi je uz štopericu, pa je označi kao uvežbanu.',
    Politics: 'Politika',
    'International relations': 'Međunarodni odnosi',
    Ethics: 'Etika',
    'Social policy': 'Socijalna politika',
    'Science and technology': 'Nauka i tehnologija',
    Gender: 'Rodna pitanja',
    'Culture and media': 'Kultura i mediji',
    'Law and justice': 'Pravo i pravda',
    Other: 'Ostalo',
    Novice: 'Početni nivo',
    Intermediate: 'Srednji nivo',
    'Open level': 'Otvoreni nivo',

    // (end of motion bank)

    // Progress report (version 1.27)

    // (end of progress report)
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
    'The coach must have the coach or admin role.': 'Trener mora da ima ulogu trenera ili administratora.',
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
    'Choose team or group.': 'Izaberi tim ili grupu.',
    'A team has from 1 to 5 speakers.': 'Tim ima od 1 do 5 govornika.',
    'A group has from 5 to 30 students.': 'Grupa ima od 5 do 30 učenika.',
    'The same pupil is listed twice.': 'Isti učenik je naveden dva puta.',
    'Every pupil must have the speaker role.': 'Svaki učenik mora da ima ulogu govornika.',
    'Groups have no skills.': 'Grupe nemaju veštine.',
    'This file is larger than 20 MB.': 'Fajl je veći od 20 [[MB]].',
    'Choose a PDF, Markdown (.md) or text (.txt) file.':
      'Izaberi [[PDF]], [[Markdown (.md)]] ili tekstualni ([[.txt]]) fajl.',
    'The file name is too long.': 'Ime fajla je predugačko.',
    'This file is not a PDF.': 'Ovaj fajl nije [[PDF]].',
    'This text file could not be read. Save it as UTF-8 text and try again.':
      'Ovaj tekstualni fajl nije mogao da se pročita. Sačuvaj ga kao [[UTF-8]] tekst i pokušaj ponovo.',
    'Choose the file again.': 'Izaberi fajl ponovo.',
    'A file that waits for a debate or material can be added to one team at a time.':
      'Fajl koji čeka debatu ili materijal može se dodati samo jednom timu odjednom.',
    'Choose a debate or material from this team.': 'Izaberi debatu ili materijal iz ovog tima.',
    'This team has too many reference files. Delete some first.':
      'Ovaj tim ima previše fajlova u literaturi. Prvo obriši neke.',
    'Choose who can see it.': 'Izaberi ko može da vidi.',
    'Sign in to see this.': 'Prijavi se da vidiš ovo.',
    'Comments are turned off for this speech.': 'Komentari su isključeni za ovaj govor.',
    'Too many comments. Try again in 15 minutes.': 'Previše komentara. Pokušaj ponovo za 15 minuta.',
    'Too many files were uploaded without being added to a team. Try again tomorrow.':
      'Previše fajlova je otpremljeno, a nisu dodati nijednom timu. Pokušaj ponovo sutra.',
    'Wait until your other uploads have finished.': 'Sačekaj da se završe ostala otpremanja.',

    // Speech timer (version 1.25)

    // (end of speech timer)

    // Motion bank (version 1.26)
    'Choose a category.': 'Izaberi kategoriju.',
    'Choose a level.': 'Izaberi nivo.',
    'Choose a format.': 'Izaberi format.',
    'Paste at least one motion.': 'Nalepi bar jednu tezu.',
    'Import at most {0} motions at a time.': 'Uvezi najviše {0} teza odjednom.',
    'A team or group can have at most {0} motions. Delete some first.':
      'Tim ili grupa može da ima najviše {0} teza. Prvo obriši neke.',

    // (end of motion bank)

    // Progress report (version 1.27)

    // (end of progress report)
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
