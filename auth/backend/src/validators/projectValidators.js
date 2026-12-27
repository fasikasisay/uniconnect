const { body, query } = require('express-validator');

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

module.exports = {
  createProjectRules,
  listProjectsRules,
};
