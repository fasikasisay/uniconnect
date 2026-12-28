const pool = require('../config/db');
const config = require('../config');
const { ok, AppError } = require('../utils/response');
const {
  INVITATION_SELECT,
  requireProject,
  listProjectMembers,
  serializeTeam,
  serializeInvitation,
  findInvitationById,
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

// ---------- Invitations ----------

const createInvitation = async (req, res) => {
  const project = await requireProject(req.params.id);
  if (project.createdBy !== req.user.id) {
    throw new AppError(403, 'Only the project creator can invite students');
  }
  if (project.status === 'approved') {
    throw new AppError(409, 'Invitations cannot be sent after approval');
  }

  const email = req.body.email.trim().toLowerCase();
  const [userRows] = await pool.query(
    'SELECT id, role, is_active FROM users WHERE email = ?',
    [email]
  );
  const target = userRows[0];
  if (!target || !target.is_active) {
    throw new AppError(404, 'No active student found with this email', { email: 'Student not found' });
  }
  if (target.role !== 'student') {
    throw new AppError(400, 'Only students can be invited to a team', { email: 'Must be a student' });
  }

  const [memberRows] = await pool.query(
    'SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?',
    [project.id, target.id]
  );
  if (memberRows.length) {
    throw new AppError(409, 'This student is already a member of the team', { email: 'Already a member' });
  }

  const [pendingRows] = await pool.query(
    "SELECT 1 FROM invitations WHERE project_id = ? AND user_id = ? AND status = 'pending'",
    [project.id, target.id]
  );
  if (pendingRows.length) {
    throw new AppError(409, 'This student already has a pending invitation', { email: 'Already invited' });
  }

  const [[{ total }]] = await pool.query(
    'SELECT COUNT(*) AS total FROM project_members WHERE project_id = ?',
    [project.id]
  );
  if (total >= config.maxTeamSize) {
    throw new AppError(409, `Team is full (maximum ${config.maxTeamSize} members)`);
  }

  const [result] = await pool.query(
    "INSERT INTO invitations (project_id, user_id, invited_by, status) VALUES (?, ?, ?, 'pending')",
    [project.id, target.id, req.user.id]
  );

  return ok(res, { invitation: await findInvitationById(result.insertId) }, 'Invitation sent', 201);
};

const listProjectInvitations = async (req, res) => {
  const project = await requireProject(req.params.id);
  const isCreator = project.createdBy === req.user.id;
  const isAdmin = req.user.role === 'admin';
  if (!isCreator && !isAdmin) {
    throw new AppError(403, 'You do not have permission to view project invitations');
  }

  const where = ['i.project_id = ?', 'p.is_deleted = 0'];
  const params = [project.id];
  if (req.query.status) {
    where.push('i.status = ?');
    params.push(req.query.status);
  }

  const [rows] = await pool.query(
    `${INVITATION_SELECT} WHERE ${where.join(' AND ')} ORDER BY i.id DESC`,
    params
  );
  return ok(res, { invitations: rows.map(serializeInvitation) });
};

const cancelInvitation = async (req, res) => {
  const project = await requireProject(req.params.id);
  if (project.createdBy !== req.user.id) {
    throw new AppError(403, 'Only the project creator can cancel invitations');
  }

  const [rows] = await pool.query(
    'SELECT id, status FROM invitations WHERE id = ? AND project_id = ?',
    [req.params.invitationId, project.id]
  );
  const inv = rows[0];
  if (!inv) {
    throw new AppError(404, 'Invitation not found');
  }
  if (inv.status !== 'pending') {
    throw new AppError(409, 'Only pending invitations can be cancelled');
  }

  await pool.query("UPDATE invitations SET status = 'cancelled' WHERE id = ?", [inv.id]);
  return ok(res, { invitation: await findInvitationById(inv.id) }, 'Invitation cancelled');
};

const listMyInvitations = async (req, res) => {
  const where = ['i.user_id = ?', 'p.is_deleted = 0'];
  const params = [req.user.id];
  if (req.query.status) {
    where.push('i.status = ?');
    params.push(req.query.status);
  }

  const [rows] = await pool.query(
    `${INVITATION_SELECT} WHERE ${where.join(' AND ')} ORDER BY i.id DESC`,
    params
  );
  return ok(res, { invitations: rows.map(serializeInvitation) });
};

const respondToInvitation = async (req, res) => {
  const invitationId = Number(req.params.invitationId);
  const { action } = req.body;

  if (action === 'reject') {
    const [rows] = await pool.query(
      `SELECT i.id, i.user_id, i.status, p.is_deleted
         FROM invitations i
         JOIN projects p ON p.id = i.project_id
        WHERE i.id = ?`,
      [invitationId]
    );
    const inv = rows[0];
    if (!inv || inv.is_deleted) throw new AppError(404, 'Invitation not found');
    if (inv.user_id !== req.user.id) {
      throw new AppError(403, 'Only the invited student can respond to this invitation');
    }
    if (inv.status !== 'pending') {
      throw new AppError(409, 'This invitation is no longer pending');
    }
    await pool.query("UPDATE invitations SET status = 'rejected' WHERE id = ?", [inv.id]);
    return ok(res, { invitation: await findInvitationById(inv.id) }, 'Invitation rejected');
  }

  // Accept inside a transaction so the team size limit cannot be exceeded by two clicks at once.
  const conn = await pool.getConnection();
  let newCount;
  try {
    await conn.beginTransaction();

    const [invRows] = await conn.query(
      'SELECT id, project_id, user_id, status FROM invitations WHERE id = ? FOR UPDATE',
      [invitationId]
    );
    const inv = invRows[0];
    if (!inv) throw new AppError(404, 'Invitation not found');

    const [projRows] = await conn.query(
      'SELECT id, status, is_deleted FROM projects WHERE id = ? FOR UPDATE',
      [inv.project_id]
    );
    const proj = projRows[0];
    if (!proj || proj.is_deleted) throw new AppError(404, 'Invitation not found');

    if (inv.user_id !== req.user.id) {
      throw new AppError(403, 'Only the invited student can respond to this invitation');
    }
    if (inv.status !== 'pending') {
      throw new AppError(409, 'This invitation is no longer pending');
    }
    if (proj.status === 'approved') {
      throw new AppError(409, 'This project is already approved and locked');
    }

    const [memberRows] = await conn.query(
      'SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?',
      [inv.project_id, req.user.id]
    );
    if (memberRows.length) {
      throw new AppError(409, 'You are already a member of this team');
    }

    const [[{ total }]] = await conn.query(
      'SELECT COUNT(*) AS total FROM project_members WHERE project_id = ?',
      [inv.project_id]
    );
    if (total >= config.maxTeamSize) {
      throw new AppError(409, `Team is full (maximum ${config.maxTeamSize} members)`);
    }

    await conn.query(
      'INSERT INTO project_members (project_id, user_id) VALUES (?, ?)',
      [inv.project_id, req.user.id]
    );
    await conn.query("UPDATE invitations SET status = 'accepted' WHERE id = ?", [inv.id]);
    newCount = total + 1;

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  return ok(
    res,
    {
      invitation: await findInvitationById(invitationId),
      memberCount: newCount,
      maxTeamSize: config.maxTeamSize,
    },
    'Invitation accepted'
  );
};

module.exports = {
  getTeam,
  renameTeam,
  removeMember,
  leaveTeam,
  createInvitation,
  listProjectInvitations,
  cancelInvitation,
  listMyInvitations,
  respondToInvitation,
};
