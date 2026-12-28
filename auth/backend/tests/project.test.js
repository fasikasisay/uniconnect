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
  return { id: r.insertId, email: email(name), token: login.body.data.token };
};

test.before(async () => {
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
  state.student1 = await createUser('student1', 'student');
  state.student2 = await createUser('student2', 'student');
  state.student3 = await createUser('student3', 'student');
  state.lecturer1 = await createUser('lecturer1', 'lecturer');
  state.lecturer2 = await createUser('lecturer2', 'lecturer');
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

// ---------- Step 2: supervisors, view, edit, supervisor change, resubmit, review, soft delete ----------

test('list supervisors returns only active lecturers', async () => {
  const r = await call('GET', `/api/projects/supervisors?search=${tag}`, { token: state.student1.token });
  assert.equal(r.status, 200);
  const ids = r.body.data.supervisors.map((s) => s.id).sort((a, b) => a - b);
  assert.deepEqual(ids, [state.lecturer1.id, state.lecturer2.id].sort((a, b) => a - b));
  assert.equal(r.body.data.supervisors[0].passwordHash, undefined);
});

test('view project: creator, supervisor, and admin allowed; outsider forbidden; missing 404', async () => {
  const byCreator = await call('GET', `/api/projects/${state.supervisedProjectId}`, { token: state.student1.token });
  assert.equal(byCreator.status, 200);
  assert.equal(byCreator.body.data.members.length, 1);
  assert.equal(byCreator.body.data.maxTeamSize, 6);

  const bySup = await call('GET', `/api/projects/${state.supervisedProjectId}`, { token: state.lecturer1.token });
  assert.equal(bySup.status, 200);

  const byAdmin = await call('GET', `/api/projects/${state.supervisedProjectId}`, { token: state.admin.token });
  assert.equal(byAdmin.status, 200);

  const byOutsider = await call('GET', `/api/projects/${state.supervisedProjectId}`, { token: state.student2.token });
  assert.equal(byOutsider.status, 403);

  const byOtherLec = await call('GET', `/api/projects/${state.supervisedProjectId}`, { token: state.lecturer2.token });
  assert.equal(byOtherLec.status, 403);

  assert.equal((await call('GET', '/api/projects/999999', { token: state.admin.token })).status, 404);
  assert.equal((await call('GET', '/api/projects/abc', { token: state.admin.token })).status, 422);
});

test('edit & change supervisor: creator only; lecturer creator can switch supervisor while pending', async () => {
  // Non-creator and admin cannot edit or change supervisor
  assert.equal(
    (await call('PUT', `/api/projects/${state.studentProjectId}`, { token: state.student2.token, body: { title: 'Hack' } })).status,
    403
  );
  assert.equal(
    (await call('PUT', `/api/projects/${state.studentProjectId}`, { token: state.admin.token, body: { title: 'Admin Edit' } })).status,
    403
  );
  assert.equal(
    (await call('PATCH', `/api/projects/${state.studentProjectId}/supervisor`, { token: state.admin.token, body: { supervisorId: state.lecturer1.id } })).status,
    403
  );

  // Empty PUT -> 400
  assert.equal(
    (await call('PUT', `/api/projects/${state.studentProjectId}`, { token: state.student1.token, body: {} })).status,
    400
  );

  // Creator edits title and description
  const edited = await call('PUT', `/api/projects/${state.studentProjectId}`, {
    token: state.student1.token,
    body: { title: `${tag} Student Project Edited`, description: 'Updated' },
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.data.project.title, `${tag} Student Project Edited`);

  // Creator sets supervisor, rejects non-lecturer, can clear to null
  const badSup = await call('PATCH', `/api/projects/${state.studentProjectId}/supervisor`, {
    token: state.student1.token,
    body: { supervisorId: state.student2.id },
  });
  assert.equal(badSup.status, 400);

  const setSup = await call('PATCH', `/api/projects/${state.studentProjectId}/supervisor`, {
    token: state.student1.token,
    body: { supervisorId: state.lecturer1.id },
  });
  assert.equal(setSup.status, 200);
  assert.equal(setSup.body.data.project.supervisorId, state.lecturer1.id);

  const clearSup = await call('PATCH', `/api/projects/${state.studentProjectId}/supervisor`, {
    token: state.student1.token,
    body: { supervisorId: null },
  });
  assert.equal(clearSup.status, 200);
  assert.equal(clearSup.body.data.project.supervisorId, null);

  // Lecturer creator can switch supervisor to lecturer2 while pending
  const switchSup = await call('PATCH', `/api/projects/${state.lecturerProjectId}/supervisor`, {
    token: state.lecturer1.token,
    body: { supervisorId: state.lecturer2.id },
  });
  assert.equal(switchSup.status, 200);
  assert.equal(switchSup.body.data.project.supervisorId, state.lecturer2.id);
});

test('review, reject, keep reason on edit, resubmit clears reason, approve cancels pending invites & locks edit', async () => {
  const pid = state.supervisedProjectId;

  // Resubmit on pending -> 409
  assert.equal((await call('POST', `/api/projects/${pid}/resubmit`, { token: state.student1.token })).status, 409);

  // Only chosen supervisor (lecturer1) can review
  assert.equal(
    (await call('POST', `/api/projects/${pid}/review`, { token: state.lecturer2.token, body: { action: 'approve' } })).status,
    403
  );
  assert.equal(
    (await call('POST', `/api/projects/${pid}/review`, { token: state.student1.token, body: { action: 'approve' } })).status,
    403
  );
  assert.equal(
    (await call('POST', `/api/projects/${pid}/review`, { token: state.admin.token, body: { action: 'approve' } })).status,
    403
  );

  // Chosen supervisor rejects with reason
  const rej = await call('POST', `/api/projects/${pid}/review`, {
    token: state.lecturer1.token,
    body: { action: 'reject', rejectionReason: 'Need clearer scope' },
  });
  assert.equal(rej.status, 200);
  assert.equal(rej.body.data.project.status, 'rejected');
  assert.equal(rej.body.data.project.rejectionReason, 'Need clearer scope');

  // Cannot review again while rejected
  assert.equal(
    (await call('POST', `/api/projects/${pid}/review`, { token: state.lecturer1.token, body: { action: 'approve' } })).status,
    409
  );

  // Editing rejected project keeps the old rejection reason until resubmit
  const editRej = await call('PUT', `/api/projects/${pid}`, {
    token: state.student1.token,
    body: { description: 'Scope is now clearer' },
  });
  assert.equal(editRej.status, 200);
  assert.equal(editRej.body.data.project.status, 'rejected');
  assert.equal(editRej.body.data.project.rejectionReason, 'Need clearer scope');

  // Only creator can resubmit
  assert.equal((await call('POST', `/api/projects/${pid}/resubmit`, { token: state.student2.token })).status, 403);

  // Resubmit returns status to pending and clears rejectionReason
  const resub = await call('POST', `/api/projects/${pid}/resubmit`, { token: state.student1.token });
  assert.equal(resub.status, 200);
  assert.equal(resub.body.data.project.status, 'pending');
  assert.equal(resub.body.data.project.rejectionReason, null);

  // Insert one pending invitation to verify approval cancels it
  const [inv] = await pool.query(
    "INSERT INTO invitations (project_id, user_id, invited_by, status) VALUES (?, ?, ?, 'pending')",
    [pid, state.student2.id, state.student1.id]
  );

  // Chosen supervisor approves -> cancels pending invitation
  const appr = await call('POST', `/api/projects/${pid}/review`, {
    token: state.lecturer1.token,
    body: { action: 'approve' },
  });
  assert.equal(appr.status, 200);
  assert.equal(appr.body.data.project.status, 'approved');
  assert.equal(appr.body.data.cancelledInvitations, 1);

  const [[invRow]] = await pool.query('SELECT status FROM invitations WHERE id = ?', [inv.insertId]);
  assert.equal(invRow.status, 'cancelled');

  // Approved project is locked for editing and supervisor change
  assert.equal(
    (await call('PUT', `/api/projects/${pid}`, { token: state.student1.token, body: { title: 'Locked Edit' } })).status,
    409
  );
  assert.equal(
    (await call('PATCH', `/api/projects/${pid}/supervisor`, { token: state.student1.token, body: { supervisorId: state.lecturer2.id } })).status,
    409
  );
});

test('soft delete: creator only, allowed even when approved, hides row instead of erasing', async () => {
  const pid = state.supervisedProjectId;

  // Non-creator and admin cannot delete
  assert.equal((await call('DELETE', `/api/projects/${pid}`, { token: state.student2.token })).status, 403);
  assert.equal((await call('DELETE', `/api/projects/${pid}`, { token: state.lecturer1.token })).status, 403);
  assert.equal((await call('DELETE', `/api/projects/${pid}`, { token: state.admin.token })).status, 403);

  // Creator can soft-delete even an approved project
  const del = await call('DELETE', `/api/projects/${pid}`, { token: state.student1.token });
  assert.equal(del.status, 200);

  // Row still exists in DB with is_deleted = 1 and deleted_at set
  const [[row]] = await pool.query('SELECT is_deleted, deleted_at FROM projects WHERE id = ?', [pid]);
  assert.equal(row.is_deleted, 1);
  assert.ok(row.deleted_at);

  // Hidden from GET by id and list
  assert.equal((await call('GET', `/api/projects/${pid}`, { token: state.student1.token })).status, 404);
  assert.equal((await call('DELETE', `/api/projects/${pid}`, { token: state.student1.token })).status, 404);
});

// ---------- Step 3: team view, rename team, remove member, leave team ----------

test('team view: creator, member, supervisor, and admin allowed; outsider forbidden', async () => {
  const pid = state.studentProjectId;
  // Add student2 and student3 directly for Step 3 tests
  await pool.query(
    'INSERT INTO project_members (project_id, user_id) VALUES (?, ?), (?, ?)',
    [pid, state.student2.id, pid, state.student3.id]
  );

  const byCreator = await call('GET', `/api/projects/${pid}/team`, { token: state.student1.token });
  assert.equal(byCreator.status, 200);
  assert.equal(byCreator.body.data.team.teamName, 'Alpha');
  assert.equal(byCreator.body.data.memberCount, 3);
  assert.equal(byCreator.body.data.maxTeamSize, 6);

  assert.equal((await call('GET', `/api/projects/${pid}/team`, { token: state.student2.token })).status, 200);
  assert.equal((await call('GET', `/api/projects/${pid}/team`, { token: state.admin.token })).status, 200);
  assert.equal((await call('GET', `/api/projects/${pid}/team`, { token: state.lecturer1.token })).status, 403);
});

test('rename team: creator only, validated, locked after approval', async () => {
  const pid = state.studentProjectId;

  assert.equal((await call('PUT', `/api/projects/${pid}/team`, { token: state.student2.token, body: { teamName: 'Bad' } })).status, 403);
  assert.equal((await call('PUT', `/api/projects/${pid}/team`, { token: state.admin.token, body: { teamName: 'Bad' } })).status, 403);
  assert.equal((await call('PUT', `/api/projects/${pid}/team`, { token: state.student1.token, body: { teamName: '  ' } })).status, 422);

  const ok = await call('PUT', `/api/projects/${pid}/team`, { token: state.student1.token, body: { teamName: 'Alpha Renamed' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.team.teamName, 'Alpha Renamed');
});

test('remove member and leave team: rules before approval', async () => {
  const pid = state.studentProjectId;

  // Non-creator and admin cannot remove members
  assert.equal((await call('DELETE', `/api/projects/${pid}/members/${state.student2.id}`, { token: state.student3.token })).status, 403);
  assert.equal((await call('DELETE', `/api/projects/${pid}/members/${state.student2.id}`, { token: state.admin.token })).status, 403);

  // Creator cannot be removed and cannot leave
  assert.equal((await call('DELETE', `/api/projects/${pid}/members/${state.student1.id}`, { token: state.student1.token })).status, 400);
  assert.equal((await call('POST', `/api/projects/${pid}/leave`, { token: state.student1.token })).status, 400);

  // Non-member cannot leave
  assert.equal((await call('POST', `/api/projects/${pid}/leave`, { token: state.lecturer1.token })).status, 403);

  // Creator removes student2
  const rem = await call('DELETE', `/api/projects/${pid}/members/${state.student2.id}`, { token: state.student1.token });
  assert.equal(rem.status, 200);
  assert.equal(rem.body.data.memberCount, 2);

  // Removing missing member -> 404
  assert.equal((await call('DELETE', `/api/projects/${pid}/members/${state.student2.id}`, { token: state.student1.token })).status, 404);

  // student3 leaves the team
  const leave = await call('POST', `/api/projects/${pid}/leave`, { token: state.student3.token });
  assert.equal(leave.status, 200);

  const view = await call('GET', `/api/projects/${pid}/team`, { token: state.student1.token });
  assert.equal(view.body.data.memberCount, 1);
});

test('team rename, remove member, and leave team are locked after approval', async () => {
  const pid = state.studentProjectId;
  // Add student2 back, assign supervisor, and approve
  await pool.query('INSERT INTO project_members (project_id, user_id) VALUES (?, ?)', [pid, state.student2.id]);
  assert.equal((await call('PATCH', `/api/projects/${pid}/supervisor`, { token: state.student1.token, body: { supervisorId: state.lecturer1.id } })).status, 200);
  assert.equal((await call('POST', `/api/projects/${pid}/review`, { token: state.lecturer1.token, body: { action: 'approve' } })).status, 200);

  assert.equal((await call('PUT', `/api/projects/${pid}/team`, { token: state.student1.token, body: { teamName: 'Locked' } })).status, 409);
  assert.equal((await call('DELETE', `/api/projects/${pid}/members/${state.student2.id}`, { token: state.student1.token })).status, 409);
  assert.equal((await call('POST', `/api/projects/${pid}/leave`, { token: state.student2.token })).status, 409);
});

// ---------- Step 4: invitations (invite by email, list, cancel, accept/reject, limit of 6) ----------

test('invitations: invite by exact email, students only, no duplicate pending, reject then re-invite, cancel', async () => {
  // Create a fresh student project for Step 4 tests
  const cp = await call('POST', '/api/projects', {
    token: state.student1.token,
    body: { title: `${tag} Invite Project`, teamName: 'InviteTeam', supervisorId: state.lecturer1.id },
  });
  assert.equal(cp.status, 201);
  const pid = cp.body.data.project.id;
  state.inviteProjectId = pid;

  // Non-creator and admin cannot invite
  assert.equal((await call('POST', `/api/projects/${pid}/invitations`, { token: state.student2.token, body: { email: state.student3.email } })).status, 403);
  assert.equal((await call('POST', `/api/projects/${pid}/invitations`, { token: state.admin.token, body: { email: state.student3.email } })).status, 403);

  // Invalid email -> 422; unknown email -> 404; lecturer -> 400; already member (creator) -> 409
  assert.equal((await call('POST', `/api/projects/${pid}/invitations`, { token: state.student1.token, body: { email: 'not-an-email' } })).status, 422);
  assert.equal((await call('POST', `/api/projects/${pid}/invitations`, { token: state.student1.token, body: { email: `${tag}.ghost@example.com` } })).status, 404);
  assert.equal((await call('POST', `/api/projects/${pid}/invitations`, { token: state.student1.token, body: { email: state.lecturer1.email } })).status, 400);
  assert.equal((await call('POST', `/api/projects/${pid}/invitations`, { token: state.student1.token, body: { email: state.student1.email } })).status, 409);

  // Invite student2 (case-insensitive exact email)
  const inv1 = await call('POST', `/api/projects/${pid}/invitations`, {
    token: state.student1.token,
    body: { email: state.student2.email.toUpperCase() },
  });
  assert.equal(inv1.status, 201);
  assert.equal(inv1.body.data.invitation.status, 'pending');
  const inv1Id = inv1.body.data.invitation.id;

  // Duplicate pending invite -> 409
  assert.equal(
    (await call('POST', `/api/projects/${pid}/invitations`, { token: state.student1.token, body: { email: state.student2.email } })).status,
    409
  );

  // Project invitations list: creator and admin allowed; others forbidden
  assert.equal((await call('GET', `/api/projects/${pid}/invitations`, { token: state.student1.token })).body.data.invitations.length, 1);
  assert.equal((await call('GET', `/api/projects/${pid}/invitations`, { token: state.admin.token })).status, 200);
  assert.equal((await call('GET', `/api/projects/${pid}/invitations`, { token: state.student2.token })).status, 403);

  // My invitations: student2 sees it; student3 does not
  const myInv = await call('GET', '/api/invitations?status=pending', { token: state.student2.token });
  assert.equal(myInv.status, 200);
  assert.ok(myInv.body.data.invitations.some((i) => i.id === inv1Id));
  assert.equal((await call('GET', '/api/invitations?status=pending', { token: state.student3.token })).body.data.invitations.length, 0);

  // Wrong user cannot respond to student2's invite
  assert.equal((await call('POST', `/api/invitations/${inv1Id}/respond`, { token: state.student3.token, body: { action: 'accept' } })).status, 403);

  // student2 rejects
  const rej = await call('POST', `/api/invitations/${inv1Id}/respond`, { token: state.student2.token, body: { action: 'reject' } });
  assert.equal(rej.status, 200);
  assert.equal(rej.body.data.invitation.status, 'rejected');

  // Cannot respond twice
  assert.equal((await call('POST', `/api/invitations/${inv1Id}/respond`, { token: state.student2.token, body: { action: 'accept' } })).status, 409);

  // Creator invites student2 again after rejection -> 201
  const inv2 = await call('POST', `/api/projects/${pid}/invitations`, { token: state.student1.token, body: { email: state.student2.email } });
  assert.equal(inv2.status, 201);
  const inv2Id = inv2.body.data.invitation.id;

  // Non-creator cannot cancel
  assert.equal((await call('PATCH', `/api/projects/${pid}/invitations/${inv2Id}/cancel`, { token: state.student2.token })).status, 403);

  // Creator cancels pending invite -> cancelled; cannot respond afterwards
  const canc = await call('PATCH', `/api/projects/${pid}/invitations/${inv2Id}/cancel`, { token: state.student1.token });
  assert.equal(canc.status, 200);
  assert.equal(canc.body.data.invitation.status, 'cancelled');
  assert.equal((await call('PATCH', `/api/projects/${pid}/invitations/${inv2Id}/cancel`, { token: state.student1.token })).status, 409);
  assert.equal((await call('POST', `/api/invitations/${inv2Id}/respond`, { token: state.student2.token, body: { action: 'accept' } })).status, 409);
});

test('team limit of 6: student creator counts as 1; 6th joins, 7th blocked; lecturer does not count', async () => {
  const pid = state.inviteProjectId;
  // Create extra students (we already have student2 and student3; need 4 more = 6 invited)
  const extra = [];
  for (let i = 4; i <= 7; i++) {
    extra.push(await createUser(`student${i}`, 'student'));
  }
  const poolStudents = [state.student2, state.student3, ...extra]; // 6 students

  // Invite first 5 and let them accept -> total = 1 (creator) + 5 = 6
  for (let i = 0; i < 5; i++) {
    const inv = await call('POST', `/api/projects/${pid}/invitations`, {
      token: state.student1.token,
      body: { email: poolStudents[i].email },
    });
    assert.equal(inv.status, 201);
    const acc = await call('POST', `/api/invitations/${inv.body.data.invitation.id}/respond`, {
      token: poolStudents[i].token,
      body: { action: 'accept' },
    });
    assert.equal(acc.status, 200);
    assert.equal(acc.body.data.memberCount, i + 2);
  }

  // Team is now full (6/6): inviting the 6th extra student (7th member) is blocked
  assert.equal(
    (await call('POST', `/api/projects/${pid}/invitations`, { token: state.student1.token, body: { email: poolStudents[5].email } })).status,
    409
  );

  // Also check race case: pending invite already existed before team became full -> accept returns 409
  await pool.query("INSERT INTO invitations (project_id, user_id, invited_by, status) VALUES (?, ?, ?, 'pending')", [pid, poolStudents[5].id, state.student1.id]);
  const [[lateInv]] = await pool.query(
    "SELECT id FROM invitations WHERE project_id = ? AND user_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1",
    [pid, poolStudents[5].id]
  );
  assert.equal(
    (await call('POST', `/api/invitations/${lateInv.id}/respond`, { token: poolStudents[5].token, body: { action: 'accept' } })).status,
    409
  );

  // Approving cancels that remaining pending invite AND blocks new invites
  const appr = await call('POST', `/api/projects/${pid}/review`, { token: state.lecturer1.token, body: { action: 'approve' } });
  assert.equal(appr.status, 200);
  assert.equal(appr.body.data.cancelledInvitations, 1);
  assert.equal(
    (await call('POST', `/api/projects/${pid}/invitations`, { token: state.student1.token, body: { email: poolStudents[5].email } })).status,
    409
  );

  // Lecturer-created project: lecturer does NOT count in limit of 6, so all 6 students can join
  const lpid = state.lecturerProjectId;
  for (let i = 0; i < 6; i++) {
    const inv = await call('POST', `/api/projects/${lpid}/invitations`, {
      token: state.lecturer1.token,
      body: { email: poolStudents[i].email },
    });
    assert.equal(inv.status, 201);
    const acc = await call('POST', `/api/invitations/${inv.body.data.invitation.id}/respond`, {
      token: poolStudents[i].token,
      body: { action: 'accept' },
    });
    assert.equal(acc.status, 200);
    assert.equal(acc.body.data.memberCount, i + 1);
  }
  // 7th student on lecturer project is blocked
  assert.equal(
    (await call('POST', `/api/projects/${lpid}/invitations`, { token: state.lecturer1.token, body: { email: state.student1.email } })).status,
    409
  );
});
