const pool = require('../config/db');
const config = require('../config');
const { ok, AppError } = require('../utils/response');
const {
  PROJECT_SELECT,
  serializeProject,
  findProjectById,
  assertActiveLecturer,
} = require('../utils/project');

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

module.exports = {
  createProject,
  listProjects,
};
