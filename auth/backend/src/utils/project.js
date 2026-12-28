const pool = require('../config/db');
const { AppError } = require('./response');

const PROJECT_SELECT = `
  SELECT
    p.id, p.title, p.description, p.status, p.supervisor_id, p.created_by,
    p.rejection_reason, p.is_deleted, p.deleted_at, p.created_at, p.updated_at,
    t.id AS team_id, t.team_name, t.created_at AS team_created_at, t.updated_at AS team_updated_at,
    s.first_name AS sup_first_name, s.last_name AS sup_last_name,
    s.email AS sup_email, s.department AS sup_department,
    c.first_name AS cr_first_name, c.last_name AS cr_last_name,
    c.email AS cr_email, c.role AS cr_role,
    (SELECT COUNT(*) FROM project_members pm WHERE pm.project_id = p.id) AS member_count
  FROM projects p
  LEFT JOIN teams t ON t.project_id = p.id
  LEFT JOIN users s ON s.id = p.supervisor_id
  JOIN users c ON c.id = p.created_by
`;

const serializeProject = (row) => ({
  id: row.id,
  title: row.title,
  description: row.description,
  status: row.status,
  supervisorId: row.supervisor_id,
  supervisor: row.supervisor_id
    ? {
        id: row.supervisor_id,
        firstName: row.sup_first_name,
        lastName: row.sup_last_name,
        email: row.sup_email,
        department: row.sup_department,
      }
    : null,
  createdBy: row.created_by,
  creator: {
    id: row.created_by,
    firstName: row.cr_first_name,
    lastName: row.cr_last_name,
    email: row.cr_email,
    role: row.cr_role,
  },
  rejectionReason: row.rejection_reason,
  isDeleted: !!row.is_deleted,
  deletedAt: row.deleted_at,
  team: row.team_id
    ? {
        id: row.team_id,
        projectId: row.id,
        teamName: row.team_name,
        createdAt: row.team_created_at,
        updatedAt: row.team_updated_at,
      }
    : null,
  memberCount: Number(row.member_count || 0),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const serializeTeam = (row) => ({
  id: row.id,
  projectId: row.project_id,
  teamName: row.team_name,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const INVITATION_SELECT = `
  SELECT
    i.id, i.project_id, i.user_id, i.invited_by, i.status, i.created_at, i.updated_at,
    p.title AS project_title, p.status AS project_status,
    t.team_name,
    u.first_name AS user_first_name, u.last_name AS user_last_name,
    u.email AS user_email, u.department AS user_department,
    ib.first_name AS by_first_name, ib.last_name AS by_last_name,
    ib.email AS by_email
  FROM invitations i
  JOIN projects p ON p.id = i.project_id
  LEFT JOIN teams t ON t.project_id = p.id
  JOIN users u ON u.id = i.user_id
  JOIN users ib ON ib.id = i.invited_by
`;

const serializeInvitation = (row) => ({
  id: row.id,
  projectId: row.project_id,
  projectTitle: row.project_title,
  projectStatus: row.project_status,
  teamName: row.team_name,
  userId: row.user_id,
  user: {
    id: row.user_id,
    firstName: row.user_first_name,
    lastName: row.user_last_name,
    email: row.user_email,
    department: row.user_department,
  },
  invitedBy: row.invited_by,
  inviter: {
    id: row.invited_by,
    firstName: row.by_first_name,
    lastName: row.by_last_name,
    email: row.by_email,
  },
  status: row.status,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const findInvitationById = async (id, db = pool) => {
  const [rows] = await db.query(
    `${INVITATION_SELECT} WHERE i.id = ? AND p.is_deleted = 0`,
    [id]
  );
  return rows[0] ? serializeInvitation(rows[0]) : null;
};

const findProjectById = async (id, db = pool) => {
  const [rows] = await db.query(
    `${PROJECT_SELECT} WHERE p.id = ? AND p.is_deleted = 0`,
    [id]
  );
  return rows[0] ? serializeProject(rows[0]) : null;
};

const requireProject = async (id, db = pool) => {
  const project = await findProjectById(id, db);
  if (!project) throw new AppError(404, 'Project not found');
  return project;
};

const listProjectMembers = async (projectId, db = pool) => {
  const [rows] = await db.query(
    `SELECT pm.id, pm.project_id, pm.user_id, pm.joined_at,
            u.first_name, u.last_name, u.email, u.role, u.university_id, u.department
       FROM project_members pm
       JOIN users u ON u.id = pm.user_id
      WHERE pm.project_id = ?
      ORDER BY pm.joined_at ASC, pm.id ASC`,
    [projectId]
  );
  return rows.map((r) => ({
    id: r.id,
    projectId: r.project_id,
    userId: r.user_id,
    firstName: r.first_name,
    lastName: r.last_name,
    email: r.email,
    role: r.role,
    universityId: r.university_id,
    department: r.department,
    joinedAt: r.joined_at,
  }));
};

const assertActiveLecturer = async (supervisorId, db = pool) => {
  const [rows] = await db.query(
    'SELECT id, role, is_active FROM users WHERE id = ?',
    [supervisorId]
  );
  const user = rows[0];
  if (!user || !user.is_active) {
    throw new AppError(400, 'Selected supervisor does not exist or is inactive', { supervisorId: 'Invalid supervisor' });
  }
  if (user.role !== 'lecturer') {
    throw new AppError(400, 'Supervisor must be a lecturer', { supervisorId: 'Must be a lecturer' });
  }
};

module.exports = {
  PROJECT_SELECT,
  INVITATION_SELECT,
  serializeProject,
  serializeTeam,
  serializeInvitation,
  findProjectById,
  findInvitationById,
  requireProject,
  listProjectMembers,
  assertActiveLecturer,
};
