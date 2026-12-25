const bcrypt = require('bcrypt');
const pool = require('../config/db');
const config = require('../config');
const { signToken } = require('../utils/token');
const { ok, AppError } = require('../utils/response');
const { COLUMNS, serialize, findById } = require('../utils/user');

const getProfile = async (req, res) => {
  const user = await findById(req.user.id);
  return ok(res, { user });
};

// Email and role are intentionally NOT editable here.
const FIELD_MAP = {
  firstName: 'first_name',
  lastName: 'last_name',
  universityId: 'university_id',
  department: 'department',
  phone: 'phone',
  bio: 'bio',
  avatarUrl: 'avatar_url',
};

const updateProfile = async (req, res) => {
  const sets = [];
  const values = [];
  for (const [key, col] of Object.entries(FIELD_MAP)) {
    if (req.body[key] !== undefined) {
      sets.push(`${col} = ?`);
      values.push(req.body[key] === '' ? null : req.body[key]);
    }
  }
  if (!sets.length) throw new AppError(400, 'No updatable fields provided');
  values.push(req.user.id);
  await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, values);
  return ok(res, { user: await findById(req.user.id) }, 'Profile updated');
};

const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
    throw new AppError(400, 'Current password is incorrect', { currentPassword: 'Incorrect password' });
  }
  if (await bcrypt.compare(newPassword, rows[0].password_hash)) {
    throw new AppError(422, 'New password must differ from the current one', { newPassword: 'Must be different' });
  }
  const hash = await bcrypt.hash(newPassword, config.bcryptRounds);
  await pool.query('UPDATE users SET password_hash = ?, password_changed_at = NOW() WHERE id = ?', [hash, req.user.id]);
  // Every older token is now rejected by authenticate(); hand back a fresh one.
  const token = signToken({ id: req.user.id, role: req.user.role });
  return ok(res, { token }, 'Password changed successfully');
};

// ---------- Admin ----------

const listUsers = async (req, res) => {
  // Express 5 query values stay strings, so coerce here (validated as ints by listRules).
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 20;
  const where = [];
  const params = [];
  if (req.query.role) { where.push('role = ?'); params.push(req.query.role); }
  if (req.query.search) {
    where.push('(first_name LIKE ? OR last_name LIKE ? OR email LIKE ?)');
    const q = `%${String(req.query.search).slice(0, 100)}%`;
    params.push(q, q, q);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM users ${clause}`, params);
  const [rows] = await pool.query(
    `SELECT ${COLUMNS} FROM users ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit]
  );
  return ok(res, { users: rows.map(serialize), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
};

const getUser = async (req, res) => {
  const user = await findById(req.params.id);
  if (!user) throw new AppError(404, 'User not found');
  return ok(res, { user });
};

const createUser = async (req, res) => {
  const { firstName, lastName, email, password, role, universityId, department } = req.body;
  const [dup] = await pool.query('SELECT 1 FROM users WHERE email = ?', [email]);
  if (dup.length) throw new AppError(409, 'Email is already registered', { email: 'Already in use' });
  const hash = await bcrypt.hash(password, config.bcryptRounds);
  const [result] = await pool.query(
    `INSERT INTO users (first_name, last_name, email, password_hash, role, university_id, department, password_changed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
    [firstName, lastName, email, hash, role, universityId || null, department || null]
  );
  return ok(res, { user: await findById(result.insertId) }, 'User created', 201);
};

const guardSelf = (req, what) => {
  if (req.user.id === req.params.id) throw new AppError(400, `You cannot ${what} your own account`);
};

const updateRole = async (req, res) => {
  guardSelf(req, 'change the role of');
  const [r] = await pool.query('UPDATE users SET role = ? WHERE id = ?', [req.body.role, req.params.id]);
  if (!r.affectedRows) throw new AppError(404, 'User not found');
  return ok(res, { user: await findById(req.params.id) }, 'Role updated');
};

const updateStatus = async (req, res) => {
  guardSelf(req, 'deactivate');
  const [r] = await pool.query('UPDATE users SET is_active = ? WHERE id = ?', [req.body.isActive ? 1 : 0, req.params.id]);
  if (!r.affectedRows) throw new AppError(404, 'User not found');
  return ok(res, { user: await findById(req.params.id) }, req.body.isActive ? 'User activated' : 'User deactivated');
};

const deleteUser = async (req, res) => {
  guardSelf(req, 'delete');
  const [r] = await pool.query('DELETE FROM users WHERE id = ?', [req.params.id]);
  if (!r.affectedRows) throw new AppError(404, 'User not found');
  return ok(res, null, 'User deleted');
};

module.exports = {
  getProfile, updateProfile, changePassword,
  listUsers, getUser, createUser, updateRole, updateStatus, deleteUser,
};
