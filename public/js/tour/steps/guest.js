// The pages that need no account: signing in and the cards around it, a guest's speeches, and what opens from a shared link
import { $, phrase } from '../../core.js';
import { called } from '../box.js';

const PASSWORD = phrase('At least 10 characters. Type the same one in both boxes.');

export const cards = {
  signIn: {
    at: '#login label:has(> #u)',
    title: phrase('Sign in'),
    text: phrase('Enter the email and password of your account, then press {0}.'),
    names: called('Sign in'),
  },
  temporary: {
    at: '#login label:has(> #pc)',
    title: phrase('Temporary password'),
    text: phrase('The password that an admin gave you. You replace it with your own on this page.'),
  },
  name: {
    at: ['#login label:has(> #sn)', '#login label:has(> #gn)'],
    title: phrase('Full name'),
    text: phrase('Your teams see this name. You can change it later.'),
  },
  email: {
    at: '#login label:has(> #se)',
    title: phrase('Your email'),
    text: phrase('Coaches add speakers to a team by their email, so your coach needs to know this one.'),
  },
  role: {
    at: ['#login label:has(> #sr)', '#login label:has(> #gr)'],
    title: phrase('Speaker or coach'),
    text: phrase(
      'A speaker trains in a team. A coach creates teams and gives them work. Later, only an admin can change this.',
    ),
  },
  password: {
    at: ['#login label:has(> #sp)', '#login label:has(> #rn)', '#login label:has(> #pn)'],
    title: phrase('Password'),
    text: PASSWORD,
  },
  existing: {
    at: '#login label:has(> #gp)',
    title: phrase('Password'),
    text: phrase('The password of the account you already have here. It is needed only this once.'),
  },
  forgotEmail: {
    at: '#login label:has(> #fe)',
    title: phrase('Your email'),
    text: phrase(
      'The address you sign in with. If it has an account, you get an email with a link to choose a new password.',
    ),
  },
  confirm: {
    at: '#login .main',
    when: () => !$('login')?.querySelector('input'),
    title: phrase('Confirm your email'),
    text: phrase('Press this button to show that the address is yours.'),
  },
  google: {
    at: '#login .google',
    title: phrase('Google account'),
    text: phrase('With this you do not need a password for this site.'),
  },
  create: {
    at: '#login form:has(#u) .alt',
    title: phrase('No account yet?'),
    text: phrase('Create one here, as a speaker or as a coach.'),
  },
  forgot: {
    at: '#forgot',
    title: phrase('Forgot password?'),
    text: phrase('You get an email with a link to choose a new one.'),
  },
};

const on = () => !document.querySelector('#g-notes .bad'); // the site can turn speech into text

export const guest = {
  off: {
    at: '#g-notes .bad',
    title: phrase('Uploading is off'),
    text: phrase('This site cannot turn recordings into text yet, so the form below is switched off.'),
  },
  file: {
    at: 'label:has(> #g-file)',
    when: on,
    title: phrase('Choose the recording'),
    text: phrase(
      'One speech, as audio or video, up to 200 MB. The site turns it into text and then deletes the recording.',
    ),
  },
  title: {
    at: 'label:has(> #g-title)',
    when: on,
    title: phrase('Title or motion'),
    text: phrase('It helps you find the speech in your list. You can leave it empty, like your name.'),
    optional: true,
  },
  send: {
    at: '#g-send',
    when: on,
    title: phrase('Send it'),
    text: phrase('Press {0}. The text is usually ready within a few minutes, in a list on this page.'),
    names: called('Upload'),
  },
  list: {
    at: '#g-list',
    title: phrase('Your speeches in this browser'),
    text: phrase('Press one to read it. Only this browser finds them, so download what you want to keep.'),
  },
  acts: {
    at: '#guest .acts',
    title: phrase('Keep it, or delete it'),
    text: phrase(
      '{0} saves the text as a file. {1} corrects mistakes. {2} removes the speech with its link and comments.',
    ),
    names: called('Download', 'Edit transcript', 'Delete'),
  },
  share: {
    at: '#guest .share-line',
    title: phrase('Show it to others'),
    text: phrase('With a link, anyone who has it can read the text and comment on it. You can stop that at any time.'),
  },
  text: {
    at: '#guest .read',
    title: phrase('The text'),
    text: phrase('A computer wrote down the speech, so expect mistakes, above all in names.'),
  },
  visitors: {
    at: '#guest .visitors',
    title: phrase('Comments from visitors'),
    text: phrase('What people with the link wrote. You can delete any of it.'),
  },
};

export const shared = {
  speech: {
    at: '#public .read',
    title: phrase('Shared speech'),
    text: phrase('Someone shares the text of a speech with you. A computer wrote it down, so expect mistakes.'),
  },
  visitors: {
    at: '#public .visitors > ul',
    title: phrase('Comments from visitors'),
    text: phrase('What other readers wrote. You can delete your own comment if you were signed in when you wrote it.'),
  },
  comment: {
    at: '#v-form',
    title: phrase('Leave a comment'),
    text: phrase('Say what you think of the speech. Everyone who can read it sees your name and comment.'),
  },
  debates: {
    at: '#public .lib-debates',
    title: phrase('Debates to watch'),
    text: phrase('Debates that this coach shares. Each has a link to its video.'),
  },
  materials: {
    at: '#public .lib-materials',
    title: phrase('Learning materials'),
    text: phrase('Links and files that this coach recommends.'),
  },
  files: {
    at: '#public .lib-files',
    title: phrase('Files'),
    text: phrase('Text files can be read here. Every file can be downloaded.'),
  },
  more: {
    at: ['#public .more', '#public-sign'],
    title: phrase('Some of it needs an account'),
    text: phrase(
      'It is shared only with people who are signed in to this site. After signing in, you come back to this page.',
    ),
  },
  broken: {
    at: '#public > .empty',
    title: phrase('Nothing opens here'),
    text: phrase('Ask whoever sent you the link for a new one.'),
  },
};
