const pool = require('../config/db');
const config = require('../config');
const { ok, AppError } = require('../utils/response');
const {
  PROJECT_SELECT,
  serializeProject,
  findProjectById,
  listProjectMembers,
  assertActiveLecturer,
} = require('../utils/project');

const listSupervisors = async (req, res) => {
  const where = ["role = 'lecturer'", 'is_active = 1'];
  const params = [];
  if (req.query.search) {
    where.push('(first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR department LIKE ?)');
    const q = `%${String(req.query.search).slice(0, 100)}%`;
    params.push(q, q, q, q);
  }
  const [rows] = await pool.query(
    `SELECT id, first_name, last_name, email, department
       FROM users
      WHERE ${where.join(' AND ')}
      ORDER BY first_name ASC, last_name ASC`,
    params
  );
  const supervisors = rows.map((u) => ({
    id: u.id,
    firstName: u.first_name,
    lastName: u.last_name,
    email: u.email,
    department: u.department,
  }));
  return ok(res, { supervisors });
};

const createProject = async (req, res) => {
  const { title, description, teamName } = req.body;
  const isLecturer = req.user.role === 'lecturer';
  const isStudent = req.user.role === 'student';

  if (!isStudent && !isLecturer) {
    throw new AppError(403, 'You do not have permission to create a project');
  }

  // Lecturer creators start as the supervisor; students may leave it empty.
  const supervisorId = isLecturer ? req.user.id : (req.body.supervisorId ?? null);

  if (!isLecturer && supervisorId !== null) {
    await assertActiveLecturer(supervisorId);
  }

  const conn = await pool.getConnection();
  let projectId;
  try {
    await conn.beginTransaction();

    const [projResult] = await conn.query(
      `INSERT INTO projects (title, description, status, supervisor_id, created_by)
       VALUES (?, ?, 'pending', ?, ?)`,
      [title, description || null, supervisorId, req.user.id]
    );
    projectId = projResult.insertId;

    await conn.query(
      'INSERT INTO teams (project_id, team_name) VALUES (?, ?)',
      [projectId, teamName]
    );

    // Student creators join the team and count toward MAX_TEAM_SIZE.
    // Lecturer creators are NOT added to project_members.
    if (isStudent) {
      await conn.query(
        'INSERT INTO project_members (project_id, user_id) VALUES (?, ?)',
        [projectId, req.user.id]
      );
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const project = await findProjectById(projectId);
  const team = project.team;
  return ok(res, { project, team }, 'Project created', 201);
};

const listProjects = async (req, res) => {
  // Express 5 query values stay strings, so coerce here (validated as ints by listProjectsRules).
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 20;

  const where = ['p.is_deleted = 0'];
  const params = [];

  if (req.user.role === 'student') {
    where.push(
      '(p.created_by = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?))'
    );
    params.push(req.user.id, req.user.id);
  } else if (req.user.role === 'lecturer') {
    where.push('(p.created_by = ? OR p.supervisor_id = ?)');
    params.push(req.user.id, req.user.id);
  }
  // Admin sees all non-deleted projects.

  if (req.query.status) {
    where.push('p.status = ?');
    params.push(req.query.status);
  }
  if (req.query.search) {
    where.push('(p.title LIKE ? OR p.description LIKE ? OR t.team_name LIKE ?)');
    const q = `%${String(req.query.search).slice(0, 100)}%`;
    params.push(q, q, q);
  }

  const clause = `WHERE ${where.join(' AND ')}`;
  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total
       FROM projects p
       LEFT JOIN teams t ON t.project_id = p.id
       ${clause}`,
    params
  );
  const [rows] = await pool.query(
    `${PROJECT_SELECT} ${clause} ORDER BY p.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit]
  );

  return ok(res, {
    projects: rows.map(serializeProject),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    maxTeamSize: config.maxTeamSize,
  });
};

const requireProject = async (id, db = pool) => {
  const project = await findProjectById(id, db);
  if (!project) throw new AppError(404, 'Project not found');
  return project;
};

const getProject = async (req, res) => {
  const project = await requireProject(req.params.id);
  const members = await listProjectMembers(project.id);

  const isAdmin = req.user.role === 'admin';
  const isCreator = project.createdBy === req.user.id;
  const isSupervisor = project.supervisorId === req.user.id;
  const isMember = members.some((m) => m.userId === req.user.id);

  if (!isAdmin && !isCreator && !isSupervisor && !isMember) {
    throw new AppError(403, 'You do not have permission to view this project');
  }

  return ok(res, {
    project,
    team: project.team,
    members,
    maxTeamSize: config.maxTeamSize,
  });
};

const updateProject = async (req, res) => {
  const project = await requireProject(req.params.id);
  if (project.createdBy !== req.user.id) {
    throw new AppError(403, 'Only the project creator can edit this project');
  }
  if (project.status === 'approved') {
    throw new AppError(409, 'Approved projects are locked and cannot be edited');
  }

  const sets = [];
  const values = [];
  if (req.body.title !== undefined) {
    sets.push('title = ?');
    values.push(req.body.title);
  }
  if (req.body.description !== undefined) {
    sets.push('description = ?');
    values.push(req.body.description === '' ? null : req.body.description);
  }
  if (req.body.supervisorId !== undefined) {
    if (req.body.supervisorId !== null) {
      await assertActiveLecturer(req.body.supervisorId);
    }
    sets.push('supervisor_id = ?');
    values.push(req.body.supervisorId);
  }

  if (!sets.length) throw new AppError(400, 'No updatable fields provided');
  values.push(project.id);
  await pool.query(`UPDATE projects SET ${sets.join(', ')} WHERE id = ?`, values);

  return ok(res, { project: await findProjectById(project.id) }, 'Project updated');
};

const setSupervisor = async (req, res) => {
  const project = await requireProject(req.params.id);
  if (project.createdBy !== req.user.id) {
    throw new AppError(403, 'Only the project creator can change the supervisor');
  }
  if (project.status === 'approved') {
    throw new AppError(409, 'Supervisor cannot be changed after approval');
  }

  const { supervisorId } = req.body;
  if (supervisorId !== null) {
    await assertActiveLecturer(supervisorId);
  }
  await pool.query('UPDATE projects SET supervisor_id = ? WHERE id = ?', [supervisorId, project.id]);

  return ok(res, { project: await findProjectById(project.id) }, 'Supervisor updated');
};

const resubmitProject = async (req, res) => {
  const project = await requireProject(req.params.id);
  if (project.createdBy !== req.user.id) {
    throw new AppError(403, 'Only the project creator can resubmit this project');
  }
  if (project.status !== 'rejected') {
    throw new AppError(409, 'Only rejected projects can be resubmitted');
  }

  await pool.query(
    "UPDATE projects SET status = 'pending', rejection_reason = NULL WHERE id = ?",
    [project.id]
  );

  return ok(res, { project: await findProjectById(project.id) }, 'Project resubmitted');
};

const reviewProject = async (req, res) => {
  const project = await requireProject(req.params.id);
  if (req.user.role !== 'lecturer' || project.supervisorId !== req.user.id) {
    throw new AppError(403, 'Only the chosen supervisor can approve or reject this project');
  }
  if (project.status !== 'pending') {
    throw new AppError(409, 'Only pending projects can be reviewed');
  }

  const { action, rejectionReason } = req.body;
  let cancelledInvitations = 0;

  if (action === 'approve') {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        "UPDATE projects SET status = 'approved', rejection_reason = NULL WHERE id = ?",
        [project.id]
      );
      const [invResult] = await conn.query(
        "UPDATE invitations SET status = 'cancelled' WHERE project_id = ? AND status = 'pending'",
        [project.id]
      );
      cancelledInvitations = invResult.affectedRows;
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return ok(
      res,
      { project: await findProjectById(project.id), cancelledInvitations },
      'Project approved'
    );
  }

  await pool.query(
    "UPDATE projects SET status = 'rejected', rejection_reason = ? WHERE id = ?",
    [rejectionReason || null, project.id]
  );
  return ok(res, { project: await findProjectById(project.id) }, 'Project rejected');
};

const deleteProject = async (req, res) => {
  const project = await requireProject(req.params.id);
  if (project.createdBy !== req.user.id) {
    throw new AppError(403, 'Only the project creator can delete this project');
  }

  // Soft delete: hide the project, never erase the row. Allowed even after approval.
  await pool.query(
    'UPDATE projects SET is_deleted = 1, deleted_at = NOW() WHERE id = ?',
    [project.id]
  );
  return ok(res, null, 'Project deleted');
};

module.exports = {
  listSupervisors,
  createProject,
  listProjects,
  getProject,
  updateProject,
  setSupervisor,
  resubmitProject,
  reviewProject,
  deleteProject,
};
