'use strict';
// Usage: node create-admin.js <email> "Full name"
// Creates an admin, or resets the password of an existing admin.
const { EMAIL, get, run, hashPassword, tempPassword } = require('./db');

(async () => {
  const username = (process.argv[2] || '').trim().toLowerCase(), name = process.argv[3];
  const old = get('SELECT * FROM users WHERE username = ?', username);
  if (!old && !EMAIL.test(username)) {
    console.error('Usage: node create-admin.js <email> "Full name"');
    process.exit(1);
  }
  if (old && old.role !== 'admin') {
    console.error(`"${username}" already exists as a ${old.role}. Use another email, or have an admin change the role in the control panel.`);
    process.exit(1);
  }
  const pw = tempPassword(), hash = await hashPassword(pw);
  if (old) {
    run('UPDATE users SET password = ?, must_change = 1 WHERE id = ?', hash, old.id);
    run('DELETE FROM sessions WHERE user_id = ?', old.id);
  } else {
    run("INSERT INTO users (username, name, role, password) VALUES (?, ?, 'admin', ?)", username, name || username, hash);
  }
  console.log(`${old ? 'Password reset for' : 'Created'} admin "${username}".`);
  console.log(`Temporary password: ${pw}`);
  console.log('You will choose a new password when you first sign in.');
})();
