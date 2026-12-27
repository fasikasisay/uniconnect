// Integration tests for Project & Team Management (runs against real MySQL DB in .env).
// Creates users and projects with a unique tag and removes them afterwards.
// Run: npm run test:projects
process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const pool = require('../src/config/db');
const app = require('../src/app');

const tag = `pt${Date.now()}`;
const email = (n) => `${tag}.${n}@example.com`;
const PW = 'Secret123';
let server, base;
const state = {};

const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
};

const createUser = async (name, role) => {
  const hash = await bcrypt.hash(PW, 4);
  const [r] = await pool.query(
    `INSERT INTO users (first_name, last_name, email, password_hash, role, password_changed_at)
     VALUES (?, 'Test', ?, ?, ?, NOW())`,
    [name, email(name), hash, role]
  );
  const login = await call('POST', '/api/auth/login', { body: { email: email(name), password: PW } });
  return { id: r.insertId, token: login.body.data.token };
};

test.before(async () => {
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
  state.student1 = await createUser('student1', 'student');
  state.student2 = await createUser('student2', 'student');
  state.lecturer1 = await createUser('lecturer1', 'lecturer');
  state.admin = await createUser('admin', 'admin');
});

test.after(async () => {
  // Delete test projects first because projects.created_by uses ON DELETE RESTRICT.
  await pool.query(
    'DELETE FROM projects WHERE created_by IN (SELECT id FROM users WHERE email LIKE ?)',
    [`${tag}.%`]
  );
  await pool.query('DELETE FROM users WHERE email LIKE ?', [`${tag}.%`]);
  await pool.end();
  server.close();
});

test('auth required: no token / bad token -> 401', async () => {
  assert.equal((await call('GET', '/api/projects')).status, 401);
  assert.equal((await call('POST', '/api/projects', { body: { title: 'X', teamName: 'T' } })).status, 401);
  assert.equal((await call('GET', '/api/projects', { token: 'bad.jwt.token' })).status, 401);
});

test('student creates project without supervisor: 201, pending, added as member', async () => {
  const r = await call('POST', '/api/projects', {
    token: state.student1.token,
    body: { title: `${tag} Student Project`, description: 'First idea', teamName: 'Alpha' },
  });
  assert.equal(r.status, 201);
  assert.equal(r.body.success, true);
  assert.equal(r.body.data.project.status, 'pending');
  assert.equal(r.body.data.project.supervisorId, null);
  assert.equal(r.body.data.project.createdBy, state.student1.id);
  assert.equal(r.body.data.project.memberCount, 1);
  assert.equal(r.body.data.team.teamName, 'Alpha');

  const [members] = await pool.query(
    'SELECT user_id FROM project_members WHERE project_id = ?',
    [r.body.data.project.id]
  );
  assert.equal(members.length, 1);
  assert.equal(members[0].user_id, state.student1.id);
  state.studentProjectId = r.body.data.project.id;
});

test('student creates project with chosen lecturer supervisor: 201', async () => {
  const r = await call('POST', '/api/projects', {
    token: state.student1.token,
    body: {
      title: `${tag} Supervised Project`,
      teamName: 'Beta',
      supervisorId: state.lecturer1.id,
    },
  });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.project.supervisorId, state.lecturer1.id);
  assert.equal(r.body.data.project.supervisor.id, state.lecturer1.id);
  assert.equal(r.body.data.project.status, 'pending');
  state.supervisedProjectId = r.body.data.project.id;
});

test('student cannot pick a non-lecturer as supervisor: 400', async () => {
  const r = await call('POST', '/api/projects', {
    token: state.student1.token,
    body: { title: 'Bad Sup', teamName: 'Team', supervisorId: state.student2.id },
  });
  assert.equal(r.status, 400);
  assert.ok(r.body.errors.supervisorId);
});

test('lecturer creates project: 201, pending, becomes supervisor, NOT in members', async () => {
  const r = await call('POST', '/api/projects', {
    token: state.lecturer1.token,
    body: { title: `${tag} Lecturer Project`, teamName: 'Gamma' },
  });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.project.status, 'pending');
  assert.equal(r.body.data.project.supervisorId, state.lecturer1.id);
  assert.equal(r.body.data.project.memberCount, 0);

  const [members] = await pool.query(
    'SELECT user_id FROM project_members WHERE project_id = ?',
    [r.body.data.project.id]
  );
  assert.equal(members.length, 0);
  state.lecturerProjectId = r.body.data.project.id;
});

test('admin cannot create project: 403', async () => {
  const r = await call('POST', '/api/projects', {
    token: state.admin.token,
    body: { title: 'Admin Try', teamName: 'NoTeam' },
  });
  assert.equal(r.status, 403);
});

test('validation: missing title or teamName -> 422', async () => {
  const r = await call('POST', '/api/projects', {
    token: state.student1.token,
    body: { description: 'Missing title and team' },
  });
  assert.equal(r.status, 422);
  assert.ok(r.body.errors.title && r.body.errors.teamName);
});

test('list projects respects roles, search, and hides deleted projects', async () => {
  // Soft-delete check row
  const del = await call('POST', '/api/projects', {
    token: state.student1.token,
    body: { title: `${tag} Hidden Project`, teamName: 'Ghost' },
  });
  assert.equal(del.status, 201);
  await pool.query('UPDATE projects SET is_deleted = 1, deleted_at = NOW() WHERE id = ?', [del.body.data.project.id]);

  // student1 sees own 2 active projects (not the deleted one, not lecturer's)
  const s1 = await call('GET', `/api/projects?search=${tag}`, { token: state.student1.token });
  assert.equal(s1.status, 200);
  assert.equal(s1.body.data.projects.length, 2);
  assert.equal(s1.body.data.maxTeamSize, 6);

  // student2 sees 0 projects
  const s2 = await call('GET', `/api/projects?search=${tag}`, { token: state.student2.token });
  assert.equal(s2.status, 200);
  assert.equal(s2.body.data.projects.length, 0);

  // lecturer1 sees created + supervised (2 projects)
  const lec = await call('GET', `/api/projects?search=${tag}`, { token: state.lecturer1.token });
  assert.equal(lec.status, 200);
  const lecIds = lec.body.data.projects.map((p) => p.id).sort((a, b) => a - b);
  assert.deepEqual(lecIds, [state.supervisedProjectId, state.lecturerProjectId].sort((a, b) => a - b));

  // admin sees all 3 non-deleted projects
  const adm = await call('GET', `/api/projects?search=${tag}`, { token: state.admin.token });
  assert.equal(adm.status, 200);
  assert.equal(adm.body.data.projects.length, 3);
  assert.ok(!adm.body.data.projects.some((p) => p.id === del.body.data.project.id));

  // status filter
  const appr = await call('GET', `/api/projects?search=${tag}&status=approved`, { token: state.admin.token });
  assert.equal(appr.status, 200);
  assert.equal(appr.body.data.projects.length, 0);

  const badStatus = await call('GET', '/api/projects?status=invalid', { token: state.admin.token });
  assert.equal(badStatus.status, 422);
});
