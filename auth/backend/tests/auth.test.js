// Integration tests: run against the real MySQL database in .env.
// Creates users with a unique tag and removes them afterwards. Run: npm test
process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const pool = require('../src/config/db');
const app = require('../src/app');
const config = require('../src/config');

const tag = `t${Date.now()}`;
const email = (n) => `${tag}.${n}@example.com`;
const PW = 'Secret123';
let server, base;
const state = {};

const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
};

test.before(async () => {
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
  // an administrator for the RBAC tests, created straight in the DB
  const bcrypt = require('bcrypt');
  const hash = await bcrypt.hash(PW, 4);
  await pool.query(
    "INSERT INTO users (first_name,last_name,email,password_hash,role,password_changed_at) VALUES ('Test','Admin',?,?, 'admin', NOW())",
    [email('admin'), hash]
  );
});

test.after(async () => {
  await pool.query('DELETE FROM users WHERE email LIKE ?', [`${tag}.%`]);
  await pool.end();
  server.close();
});

test('register student: 201, password hashed with bcrypt, token returned', async () => {
  const r = await call('POST', '/api/auth/register', { body: { firstName: 'Abel', lastName: 'Tesfaye', email: email('student'), password: PW, universityId: `S-${tag}` } });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.user.role, 'student');
  assert.ok(r.body.data.token);
  assert.equal(r.body.data.user.password_hash, undefined);
  assert.equal(r.body.data.user.passwordHash, undefined);
  const [[row]] = await pool.query('SELECT password_hash FROM users WHERE email = ?', [email('student')]);
  assert.match(row.password_hash, /^\$2[aby]\$12\$/);
  assert.notEqual(row.password_hash, PW);
});

test('register lecturer: 201', async () => {
  const r = await call('POST', '/api/auth/register', { body: { firstName: 'Lia', lastName: 'Bekele', email: email('lecturer'), password: PW, role: 'lecturer', department: 'CS' } });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.user.role, 'lecturer');
});

test('register admin: refused without code, refused with wrong code, allowed with correct code', async () => {
  const b = { firstName: 'Ad', lastName: 'Min', email: email('admin2'), password: PW, role: 'admin' };
  assert.equal((await call('POST', '/api/auth/register', { body: b })).status, 403);
  assert.equal((await call('POST', '/api/auth/register', { body: { ...b, adminCode: 'wrong' } })).status, 403);
  const ok = await call('POST', '/api/auth/register', { body: { ...b, adminCode: config.adminRegistrationCode } });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.data.user.role, 'admin');
});

test('register validation: bad email, weak password, missing names -> 422 with field errors', async () => {
  const r = await call('POST', '/api/auth/register', { body: { email: 'nope', password: 'weak' } });
  assert.equal(r.status, 422);
  assert.ok(r.body.errors.email && r.body.errors.password && r.body.errors.firstName && r.body.errors.lastName);
});

test('register duplicate email -> 409', async () => {
  const r = await call('POST', '/api/auth/register', { body: { firstName: 'A', lastName: 'B', email: email('student'), password: PW } });
  assert.equal(r.status, 409);
});

test('login: success, wrong password and unknown email give the same 401 message', async () => {
  const good = await call('POST', '/api/auth/login', { body: { email: email('student'), password: PW } });
  assert.equal(good.status, 200);
  state.studentToken = good.body.data.token;
  const bad = await call('POST', '/api/auth/login', { body: { email: email('student'), password: 'Wrong1234' } });
  const unknown = await call('POST', '/api/auth/login', { body: { email: email('ghost'), password: PW } });
  assert.equal(bad.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(bad.body.message, unknown.body.message);
});

test('protected routes: no token, garbage token -> 401', async () => {
  assert.equal((await call('GET', '/api/users/profile')).status, 401);
  assert.equal((await call('GET', '/api/users/profile', { token: 'abc.def.ghi' })).status, 401);
});

test('profile: read, update allowed fields, cannot change email/role, validation', async () => {
  const t = state.studentToken;
  const get = await call('GET', '/api/users/profile', { token: t });
  assert.equal(get.status, 200);
  assert.equal(get.body.data.user.email, email('student'));

  const up = await call('PUT', '/api/users/profile', { token: t, body: { firstName: 'Abebe', bio: 'CS student', phone: '+251 911 000000', department: 'Computer Science', email: 'hacker@x.com', role: 'admin' } });
  assert.equal(up.status, 200);
  assert.equal(up.body.data.user.firstName, 'Abebe');
  assert.equal(up.body.data.user.bio, 'CS student');
  assert.equal(up.body.data.user.email, email('student'));
  assert.equal(up.body.data.user.role, 'student');

  assert.equal((await call('PUT', '/api/users/profile', { token: t, body: { phone: 'abc' } })).status, 422);
  assert.equal((await call('PUT', '/api/users/profile', { token: t, body: {} })).status, 400);
});

test('RBAC: student cannot use admin endpoints (403), admin can', async () => {
  const t = state.studentToken;
  assert.equal((await call('GET', '/api/users', { token: t })).status, 403);
  assert.equal((await call('GET', '/api/users/1', { token: t })).status, 403);
  assert.equal((await call('PATCH', '/api/users/1/role', { token: t, body: { role: 'admin' } })).status, 403);
  assert.equal((await call('DELETE', '/api/users/1', { token: t })).status, 403);
  assert.equal((await call('POST', '/api/users', { token: t, body: {} })).status, 403);

  const a = await call('POST', '/api/auth/login', { body: { email: email('admin'), password: PW } });
  state.adminToken = a.body.data.token;
  const list = await call('GET', '/api/users?limit=5&role=student', { token: state.adminToken });
  assert.equal(list.status, 200);
  assert.ok(Array.isArray(list.body.data.users));
  assert.ok(list.body.data.pagination.total >= 1);
  assert.ok(list.body.data.users.every((u) => u.role === 'student' && !('passwordHash' in u)));
});

test('admin: create user, change role, deactivate/activate, delete, cannot target self', async () => {
  const A = state.adminToken;
  const created = await call('POST', '/api/users', { token: A, body: { firstName: 'New', lastName: 'Person', email: email('created'), password: PW, role: 'lecturer' } });
  assert.equal(created.status, 201);
  const id = created.body.data.user.id;

  assert.equal((await call('PATCH', `/api/users/${id}/role`, { token: A, body: { role: 'student' } })).body.data.user.role, 'student');
  assert.equal((await call('PATCH', `/api/users/${id}/role`, { token: A, body: { role: 'god' } })).status, 422);

  await call('PATCH', `/api/users/${id}/status`, { token: A, body: { isActive: false } });
  const blocked = await call('POST', '/api/auth/login', { body: { email: email('created'), password: PW } });
  assert.equal(blocked.status, 403);
  await call('PATCH', `/api/users/${id}/status`, { token: A, body: { isActive: true } });
  assert.equal((await call('POST', '/api/auth/login', { body: { email: email('created'), password: PW } })).status, 200);

  const me = await call('GET', '/api/auth/me', { token: A });
  const selfId = me.body.data.user.id;
  assert.equal((await call('DELETE', `/api/users/${selfId}`, { token: A })).status, 400);
  assert.equal((await call('PATCH', `/api/users/${selfId}/role`, { token: A, body: { role: 'student' } })).status, 400);

  assert.equal((await call('DELETE', `/api/users/${id}`, { token: A })).status, 200);
  assert.equal((await call('GET', `/api/users/${id}`, { token: A })).status, 404);
});

test('role change takes effect immediately on existing tokens', async () => {
  const lec = await call('POST', '/api/auth/login', { body: { email: email('lecturer'), password: PW } });
  const lt = lec.body.data.token;
  const id = lec.body.data.user.id;
  assert.equal((await call('GET', '/api/users', { token: lt })).status, 403);
  await call('PATCH', `/api/users/${id}/role`, { token: state.adminToken, body: { role: 'admin' } });
  assert.equal((await call('GET', '/api/users', { token: lt })).status, 200); // token was issued as lecturer
  await call('PATCH', `/api/users/${id}/role`, { token: state.adminToken, body: { role: 'lecturer' } });
  assert.equal((await call('GET', '/api/users', { token: lt })).status, 403);
});

test('change password: wrong current, weak new, mismatch, success; old password and old token stop working', async () => {
  const t = state.studentToken;
  assert.equal((await call('PUT', '/api/users/change-password', { token: t, body: { currentPassword: 'Nope12345', newPassword: 'Newpass123', confirmPassword: 'Newpass123' } })).status, 400);
  assert.equal((await call('PUT', '/api/users/change-password', { token: t, body: { currentPassword: PW, newPassword: 'short', confirmPassword: 'short' } })).status, 422);
  assert.equal((await call('PUT', '/api/users/change-password', { token: t, body: { currentPassword: PW, newPassword: 'Newpass123', confirmPassword: 'Different123' } })).status, 422);
  assert.equal((await call('PUT', '/api/users/change-password', { token: t, body: { currentPassword: PW, newPassword: PW, confirmPassword: PW } })).status, 422);

  await new Promise((r) => setTimeout(r, 1100)); // token iat is second-granularity
  const ok = await call('PUT', '/api/users/change-password', { token: t, body: { currentPassword: PW, newPassword: 'Newpass123', confirmPassword: 'Newpass123' } });
  assert.equal(ok.status, 200);
  state.newToken = ok.body.data.token;

  assert.equal((await call('GET', '/api/users/profile', { token: t })).status, 401);          // old token dead
  assert.equal((await call('GET', '/api/users/profile', { token: state.newToken })).status, 200); // new token works
  assert.equal((await call('POST', '/api/auth/login', { body: { email: email('student'), password: PW } })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { body: { email: email('student'), password: 'Newpass123' } })).status, 200);
});

test('logout revokes the token; /me and profile then return 401', async () => {
  const login = await call('POST', '/api/auth/login', { body: { email: email('student'), password: 'Newpass123' } });
  const t = login.body.data.token;
  assert.equal((await call('GET', '/api/auth/me', { token: t })).status, 200);
  assert.equal((await call('POST', '/api/auth/logout', { token: t })).status, 200);
  assert.equal((await call('GET', '/api/auth/me', { token: t })).status, 401);
  assert.equal((await call('GET', '/api/users/profile', { token: t })).status, 401);
  assert.equal((await call('POST', '/api/auth/logout', { token: t })).status, 401);
});

test('expired and tampered tokens are rejected', async () => {
  const jwt = require('jsonwebtoken');
  const me = await call('GET', '/api/auth/me', { token: state.newToken });
  const id = me.body.data.user.id;
  const expired = jwt.sign({ role: 'admin' }, config.jwt.secret, { subject: String(id), expiresIn: -10, jwtid: 'x-expired' });
  assert.equal((await call('GET', '/api/users/profile', { token: expired })).status, 401);
  const forged = jwt.sign({ role: 'admin' }, 'a-different-secret-that-is-long-enough-123456', { subject: String(id), expiresIn: '1h', jwtid: 'x-forged' });
  assert.equal((await call('GET', '/api/users', { token: forged })).status, 401);
  const none = jwt.sign({ role: 'admin' }, '', { algorithm: 'none', subject: String(id), jwtid: 'x-none' });
  assert.equal((await call('GET', '/api/users', { token: none })).status, 401);
});

test('unknown route -> 404 JSON, malformed JSON -> 400', async () => {
  assert.equal((await call('GET', '/api/nothing')).status, 404);
  const res = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
  assert.equal(res.status, 400);
});
