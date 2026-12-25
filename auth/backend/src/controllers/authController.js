const bcrypt = require('bcrypt');
const pool = require('../config/db');
const config = require('../config');
const { signToken } = require('../utils/token');
const { ok, AppError } = require('../utils/response');
const { serialize, findById } = require('../utils/user');

// Compared against when the email is unknown so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', config.bcryptRounds);

const register = async (req, res) => {
  const { firstName, lastName, email, password, universityId, department } = req.body;
  const role = req.body.role || 'student';

  if (role === 'admin') {
    const code = req.body.adminCode;
    if (!config.adminRegistrationCode || code !== config.adminRegistrationCode) {
      throw new AppError(403, 'Administrator accounts cannot be self-registered without a valid admin code');
    }
  }

  const [dup] = await pool.query('SELECT 1 FROM users WHERE email = ?', [email]);
  if (dup.length) throw new AppError(409, 'Email is already registered', { email: 'Already in use' });

  const hash = await bcrypt.hash(password, config.bcryptRounds);
  const [result] = await pool.query(
    `INSERT INTO users (first_name, last_name, email, password_hash, role, university_id, department, password_changed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
    [firstName, lastName, email, hash, role, universityId || null, department || null]
  );

  const user = await findById(result.insertId);
  const token = signToken({ id: user.id, role: user.role });
  return ok(res, { user, token }, 'Registration successful', 201);
};

const login = async (req, res) => {
  const { email, password } = req.body;
  const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
  const row = rows[0];

  const valid = await bcrypt.compare(password, row ? row.password_hash : DUMMY_HASH);
  if (!row || !valid) throw new AppError(401, 'Invalid email or password');
  if (!row.is_active) throw new AppError(403, 'Account is deactivated. Contact an administrator.');

  await pool.query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [row.id]);
  const token = signToken({ id: row.id, role: row.role });
  return ok(res, { user: serialize({ ...row, last_login_at: new Date() }), token }, 'Login successful');
};

// Revokes the presented token until its natural expiry.
const logout = async (req, res) => {
  const { jti, exp } = req.token;
  await pool.query(
    'INSERT IGNORE INTO token_blacklist (jti, user_id, expires_at) VALUES (?, ?, FROM_UNIXTIME(?))',
    [jti, req.user.id, exp]
  );
  // Opportunistic cleanup of rows that can no longer matter.
  await pool.query('DELETE FROM token_blacklist WHERE expires_at < NOW()');
  return ok(res, null, 'Logged out successfully');
};

const me = async (req, res) => {
  const user = await findById(req.user.id);
  return ok(res, { user });
};

module.exports = { register, login, logout, me };
