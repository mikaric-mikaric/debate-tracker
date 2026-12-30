'use strict';
// The control panel
module.exports = {
  Teams: 'Timovi',
  'Tab order': 'Redosled kartica',
  'Training tab order': 'Redosled na kartici Trening',
  'Save order': 'Sačuvaj redosled',
  'This order is not saved yet.': 'Ovaj redosled još nije sačuvan.',
  'Save the order': 'Čuvanje redosleda',
  'Who gets this order?': 'Ko dobija ovaj redosled?',
  'Only new teams': 'Samo novi timovi',
  'Every team now': 'Svi timovi odmah',
  'The order is saved.': 'Redosled je sačuvan.',
  'The order of the sections on the Training tab of teams and groups. Groups have no Skills.':
    'Redosled delova na kartici Trening kod timova i grupa. Grupe nemaju veštine.',
  Section: 'Deo',
  'The order of the tabs on every team and group page, for everyone. Upload speech and Timer always come first.':
    'Redosled kartica na stranici svakog tima i grupe, za sve korisnike. Dodaj govor i Tajmer su uvek prvi.',
  Tab: 'Kartica',
  People: 'Ljudi',
  'Choose…': 'Izaberi…',
  'Edit person': 'Izmeni osobu',
  'Add person': 'Dodaj osobu',
  Role: 'Uloga',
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
  Backup: 'Rezervna kopija',
  'The database is copied on this server every day. Download a backup now and then and keep it somewhere else, in case the server is lost.':
    'Baza se svakog dana kopira na ovom serveru. S vremena na vreme preuzmi rezervnu kopiju i sačuvaj je negde drugde, za slučaj da se server izgubi.',
  "With the backup and the app's code, the site can be set up again. It holds all accounts and transcripts, and the passwords for email and Google sign-in, so keep it private.":
    'Pomoću rezervne kopije i koda aplikacije sajt može ponovo da se postavi. U njoj su svi nalozi i transkripti, kao i lozinke za imejl i za prijavu preko [[Google]] naloga, pa je čuvaj privatno.',
  'Download backup': 'Preuzmi rezervnu kopiju',
  'Preparing the backup: {0}%': 'Priprema rezervne kopije: {0}%',
  'The backup is ready ({0}). If the download does not start by itself:':
    'Rezervna kopija je spremna ({0}). Ako preuzimanje ne počne samo:',
  'Save the file': 'Sačuvaj fajl',
  'The app was restarted before the backup was ready. Try again.':
    'Aplikacija je ponovo pokrenuta pre nego što je rezervna kopija bila spremna. Pokušaj ponovo.',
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
  'Speakers, one per line': 'Govornici, jedan po redu',
  'Find a speaker to add': 'Pronađi govornika za dodavanje',
  "A team has 1 to 5 speakers, and a group 5 to 30 students. Type each speaker's email on its own line, or find them by name below.":
    'Tim ima od 1 do 5 govornika, a grupa od 5 do 30 učenika. Upiši imejl svakog govornika u poseban red ili ga pronađi po imenu ispod.',
  'No teams yet. Each team has one coach and 1 to 5 speakers; each group has one coach and 5 to 30 students.':
    'Još nema timova. Svaki tim ima jednog trenera i od 1 do 5 govornika; svaka grupa ima jednog trenera i od 5 do 30 učenika.',
  'Add a coach and at least one speaker below, then create a team.':
    'Dodaj trenera i bar jednog govornika ispod, pa napravi tim.',
  '(group)': '(grupa)',
  '{0} students': ['{0} učenik', '{0} učenika', '{0} učenika'],
  'Guest speeches': 'Govori gostiju',
  'Speeches that people uploaded without an account. They stay until they or an admin deletes them.':
    'Govori koje su ljudi otpremili bez naloga. Ostaju dok ih ne obrišu oni ili administrator.',
  'No guest speeches.': 'Nema govora gostiju.',
  Uploaded: 'Otpremljeno',
  Length: 'Trajanje',
  'The speech "{0}" of a guest will be deleted for good, with its link and comments.':
    'Govor gosta „{0}“ biće trajno obrisan, zajedno sa linkom i komentarima.',
  'Delete old ones': 'Obriši stare',
  'Delete old guest speeches?': 'Obrisati stare govore gostiju?',
  'Uploaded before': 'Otpremljeni pre',
  'Guest speeches uploaded before this day are deleted for good, with their links and comments.':
    'Govori gostiju otpremljeni pre ovog dana trajno se brišu, zajedno sa linkovima i komentarima.',
  'Deleted: {0}': 'Obrisano: {0}',
};
