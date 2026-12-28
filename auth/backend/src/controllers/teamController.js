const pool = require('../config/db');
const config = require('../config');
const { ok, AppError } = require('../utils/response');
const {
  requireProject,
  listProjectMembers,
  serializeTeam,
} = require('../utils/project');

const getTeam = async (req, res) => {
  const project = await requireProject(req.params.id);
  const members = await listProjectMembers(project.id);

  const isAdmin = req.user.role === 'admin';
  const isCreator = project.createdBy === req.user.id;
  const isSupervisor = project.supervisorId === req.user.id;
  const isMember = members.some((m) => m.userId === req.user.id);

  if (!isAdmin && !isCreator && !isSupervisor && !isMember) {
    throw new AppError(403, 'You do not have permission to view this team');
  }

  return ok(res, {
    project: {
      id: project.id,
      title: project.title,
      status: project.status,
      createdBy: project.createdBy,
    },
    team: project.team,
    members,
    memberCount: members.length,
    maxTeamSize: config.maxTeamSize,
  });
};

const renameTeam = async (req, res) => {
  const project = await requireProject(req.params.id);
  if (project.createdBy !== req.user.id) {
    throw new AppError(403, 'Only the project creator can rename the team');
  }
  if (project.status === 'approved') {
    throw new AppError(409, 'Team name cannot be changed after approval');
  }

  const { teamName } = req.body;
  await pool.query(
    'UPDATE teams SET team_name = ? WHERE project_id = ?',
    [teamName, project.id]
  );
  const [rows] = await pool.query('SELECT * FROM teams WHERE project_id = ?', [project.id]);
  return ok(res, { team: serializeTeam(rows[0]) }, 'Team name updated');
};

const removeMember = async (req, res) => {
  const project = await requireProject(req.params.id);
  if (project.createdBy !== req.user.id) {
    throw new AppError(403, 'Only the project creator can remove members');
  }
  if (project.status === 'approved') {
    throw new AppError(409, 'Members cannot be removed after approval');
  }

  const targetUserId = Number(req.params.userId);
  if (targetUserId === project.createdBy) {
    throw new AppError(400, 'Project creator cannot be removed from the team');
  }

  const [result] = await pool.query(
    'DELETE FROM project_members WHERE project_id = ? AND user_id = ?',
    [project.id, targetUserId]
  );
  if (!result.affectedRows) {
    throw new AppError(404, 'Member not found in this team');
  }

  const members = await listProjectMembers(project.id);
  return ok(
    res,
    { members, memberCount: members.length, maxTeamSize: config.maxTeamSize },
    'Member removed'
  );
};

const leaveTeam = async (req, res) => {
  const project = await requireProject(req.params.id);
  if (project.createdBy === req.user.id) {
    throw new AppError(400, 'Project creator cannot leave the team');
  }
  if (project.status === 'approved') {
    throw new AppError(409, 'You cannot leave the team after approval');
  }

  const [result] = await pool.query(
    'DELETE FROM project_members WHERE project_id = ? AND user_id = ?',
    [project.id, req.user.id]
  );
  if (!result.affectedRows) {
    throw new AppError(403, 'You are not a member of this team');
  }

  return ok(res, null, 'You left the team');
};

module.exports = {
  getTeam,
  renameTeam,
  removeMember,
  leaveTeam,
};
