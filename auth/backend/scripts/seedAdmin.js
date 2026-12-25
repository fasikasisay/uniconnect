// Creates the first administrator from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD.
// Skips if a user with that email already exists.
const bcrypt = require('bcrypt');
const config = require('../src/config');
const pool = require('../src/config/db');

(async () => {
  const email = (process.env.SEED_ADMIN_EMAIL || '').toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env');
  const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
  if (existing.length) {
    console.log(`Admin ${email} already exists, nothing to do.`);
    return;
  }
  const hash = await bcrypt.hash(password, config.bcryptRounds);
  await pool.query(
    `INSERT INTO users (first_name, last_name, email, password_hash, role, password_changed_at)
     VALUES ('System', 'Administrator', ?, ?, 'admin', NOW())`,
    [email, hash]
  );
  console.log(`Admin created: ${email}`);
})()
  .catch((e) => {
    console.error('Seed failed:', e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
