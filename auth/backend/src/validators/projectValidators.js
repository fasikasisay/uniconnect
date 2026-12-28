const { body, param, query } = require('express-validator');

const projectIdParam = [
  param('id').isInt({ min: 1 }).withMessage('Invalid project id').toInt(),
];

const isNullablePositiveInt = (v) => {
  if (v === null) return true;
  if (typeof v === 'number' && Number.isInteger(v) && v >= 1) return true;
  throw new Error('Must be a valid supervisor id or null');
};

const createProjectRules = [
  body('title')
    .isString().withMessage('Title is required')
    .trim()
    .isLength({ min: 1, max: 150 }).withMessage('Title must be 1-150 characters'),
  body('description')
    .optional({ values: 'falsy' })
    .isString().withMessage('Description must be text')
    .trim()
    .isLength({ max: 2000 }).withMessage('Description must be at most 2000 characters'),
  body('teamName')
    .isString().withMessage('Team name is required')
    .trim()
    .isLength({ min: 1, max: 100 }).withMessage('Team name must be 1-100 characters'),
  body('supervisorId')
    .optional({ values: 'null' })
    .isInt({ min: 1 }).withMessage('Invalid supervisor id')
    .toInt(),
];

const listProjectsRules = [
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  query('status').optional().isIn(['pending', 'approved', 'rejected']).withMessage('Invalid status filter'),
  query('search').optional().isString().trim().isLength({ max: 100 }),
];

const supervisorListRules = [
  query('search').optional().isString().trim().isLength({ max: 100 }),
];

const updateProjectRules = [
  ...projectIdParam,
  body('title')
    .optional()
    .isString().withMessage('Title must be text')
    .trim()
    .isLength({ min: 1, max: 150 }).withMessage('Title must be 1-150 characters'),
  body('description')
    .optional({ values: 'null' })
    .isString().withMessage('Description must be text')
    .trim()
    .isLength({ max: 2000 }).withMessage('Description must be at most 2000 characters'),
  body('supervisorId')
    .optional()
    .custom(isNullablePositiveInt),
];

const setSupervisorRules = [
  ...projectIdParam,
  body('supervisorId').custom(isNullablePositiveInt),
];

const reviewProjectRules = [
  ...projectIdParam,
  body('action')
    .isIn(['approve', 'reject']).withMessage('Action must be approve or reject'),
  body('rejectionReason')
    .optional({ values: 'falsy' })
    .isString().withMessage('Rejection reason must be text')
    .trim()
    .isLength({ max: 1000 }).withMessage('Rejection reason must be at most 1000 characters'),
];

const renameTeamRules = [
  ...projectIdParam,
  body('teamName')
    .isString().withMessage('Team name is required')
    .trim()
    .isLength({ min: 1, max: 100 }).withMessage('Team name must be 1-100 characters'),
];

const memberIdParam = [
  ...projectIdParam,
  param('userId').isInt({ min: 1 }).withMessage('Invalid user id').toInt(),
];

const createInvitationRules = [
  ...projectIdParam,
  body('email')
    .isString().withMessage('Email is required')
    .trim()
    .isEmail().withMessage('Valid email is required')
    .isLength({ max: 255 }),
];

const invitationStatusQuery = [
  query('status')
    .optional()
    .isIn(['pending', 'accepted', 'rejected', 'cancelled'])
    .withMessage('Invalid invitation status'),
];

const listProjectInvitationsRules = [
  ...projectIdParam,
  ...invitationStatusQuery,
];

const cancelInvitationRules = [
  ...projectIdParam,
  param('invitationId').isInt({ min: 1 }).withMessage('Invalid invitation id').toInt(),
];

const respondInvitationRules = [
  param('invitationId').isInt({ min: 1 }).withMessage('Invalid invitation id').toInt(),
  body('action')
    .isIn(['accept', 'reject'])
    .withMessage('Action must be accept or reject'),
];

module.exports = {
  projectIdParam,
  createProjectRules,
  listProjectsRules,
  supervisorListRules,
  updateProjectRules,
  setSupervisorRules,
  reviewProjectRules,
  renameTeamRules,
  memberIdParam,
  createInvitationRules,
  invitationStatusQuery,
  listProjectInvitationsRules,
  cancelInvitationRules,
  respondInvitationRules,
};
