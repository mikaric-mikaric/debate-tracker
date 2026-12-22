'use strict';
// Usage: node create-admin.js <email> "Full name"
// Creates an admin, or resets the password of an existing admin.
const { EMAIL } = require('./lib/config');
const { hashPassword, tempPassword } = require('./lib/accounts/passwords');
const { byEmail, addUser, resetPassword } = require('./lib/accounts/users');

function stop(message) {
  console.error(message);
  process.exit(1);
}
(async () => {
  const email = (process.argv[2] || '').trim().toLowerCase(),
    name = (process.argv[3] || '').trim(),
    old = byEmail(email);
  if (!old && !EMAIL.test(email)) stop('Usage: node create-admin.js <email> "Full name"');
  if (old && old.role !== 'admin')
    stop(
      `"${email}" already exists as a ${old.role}. Use another email, or have an admin change the role in the control panel.`,
    );
  if (name.length > 100) stop('The name is too long (100 characters at most).');
  let password;
  if (old) password = await resetPassword(old.id);
  else {
    password = tempPassword();
    addUser({ email, name: name || email, role: 'admin', password: await hashPassword(password), mustChange: true });
  }
  console.log(`${old ? 'Password reset for' : 'Created'} admin "${email}".`);
  if (old && name && name !== old.name)
    console.log(`The name was not changed. It is still "${old.name}". You can change it in the control panel.`);
  if (old?.google_sub)
    console.log(
      'Google sign-in was disconnected. To connect it again, choose Continue with Google and enter the new password.',
    );
  console.log(`Temporary password: ${password}`);
  console.log('You will choose a new password when you first sign in.');
})();
