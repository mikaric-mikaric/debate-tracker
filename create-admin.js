'use strict';
// Usage: node create-admin.js <email> "Full name"
// Creates an admin, or resets the password of an existing admin.
const { EMAIL, get, run, tx, hashPassword, tempPassword } = require('./db');

(async () => {
  const username = (process.argv[2] || '').trim().toLowerCase(),
    name = (process.argv[3] || '').trim();
  const old = get('SELECT * FROM users WHERE username = ?', username);
  if (!old && !EMAIL.test(username)) {
    console.error('Usage: node create-admin.js <email> "Full name"');
    process.exit(1);
  }
  if (old && old.role !== 'admin') {
    console.error(
      `"${username}" already exists as a ${old.role}. Use another email, or have an admin change the role in the control panel.`,
    );
    process.exit(1);
  }
  if (name.length > 100) {
    console.error('The name is too long (100 characters at most).');
    process.exit(1);
  }
  const pw = tempPassword(),
    hash = await hashPassword(pw);
  if (old) {
    tx(() => {
      // As in the control panel's reset: Google and the calendar link go too, in case someone else controls them
      run('UPDATE users SET password = ?, must_change = 1, google_sub = NULL, feed = NULL WHERE id = ?', hash, old.id);
      run('DELETE FROM sessions WHERE user_id = ?', old.id);
      run("DELETE FROM email_links WHERE user_id = ? AND kind = 'reset'", old.id);
    });
  } else {
    run(
      "INSERT INTO users (username, name, role, password) VALUES (?, ?, 'admin', ?)",
      username,
      name || username,
      hash,
    );
  }
  console.log(`${old ? 'Password reset for' : 'Created'} admin "${username}".`);
  if (old && name && name !== old.name)
    console.log(`The name was not changed. It is still "${old.name}". You can change it in the control panel.`);
  if (old?.google_sub)
    console.log(
      'Google sign-in was disconnected. To connect it again, choose Continue with Google and enter the new password.',
    );
  console.log(`Temporary password: ${pw}`);
  console.log('You will choose a new password when you first sign in.');
})();
