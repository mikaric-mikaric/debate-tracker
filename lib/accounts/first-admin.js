'use strict';
// For hosts without a terminal: creates the first admin from the settings ADMIN_EMAIL and ADMIN_PASSWORD.
const { EMAIL, firstAdmin } = require('../config');
const { get } = require('../db');
const { hashPassword } = require('./passwords');
const { byEmail, addUser } = require('./users');

const noAdmin = () => !get("SELECT 1 x FROM users WHERE role = 'admin'");

// It does nothing once there is an admin
async function createFirstAdmin() {
  const { email, password } = firstAdmin;
  if (!noAdmin()) return;
  if (!email) return console.log('No admin yet. Run: node create-admin.js <email> "Full name"');
  if (!EMAIL.test(email) || password.length < 10 || password.length > 200)
    return console.error(
      'No admin was created. ADMIN_EMAIL must be an email address and ADMIN_PASSWORD needs 10 to 200 characters.',
    );
  const hash = await hashPassword(password);
  if (!noAdmin()) return; // checked again, because hashing takes a moment
  if (byEmail(email)) return console.error('No admin was created, because ADMIN_EMAIL already has an account.');
  addUser({ email, name: 'Admin', role: 'admin', password: hash, mustChange: true });
  console.log(`Created admin ${email}. You will choose a new password when you first sign in.`);
}

module.exports = { createFirstAdmin };
