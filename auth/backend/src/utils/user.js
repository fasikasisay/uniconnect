const pool = require('../config/db');

const COLUMNS = `id, first_name, last_name, email, role, university_id, department,
  phone, bio, avatar_url, is_active, last_login_at, created_at, updated_at`;

// Public shape of a user. Never includes password_hash.
const serialize = (u) => ({
  id: u.id,
  firstName: u.first_name,
  lastName: u.last_name,
  email: u.email,
  role: u.role,
  universityId: u.university_id,
  department: u.department,
  phone: u.phone,
  bio: u.bio,
  avatarUrl: u.avatar_url,
  isActive: !!u.is_active,
  lastLoginAt: u.last_login_at,
  createdAt: u.created_at,
  updatedAt: u.updated_at,
});

const findById = async (id) => {
  const [rows] = await pool.query(`SELECT ${COLUMNS} FROM users WHERE id = ?`, [id]);
  return rows[0] ? serialize(rows[0]) : null;
};

module.exports = { COLUMNS, serialize, findById };
