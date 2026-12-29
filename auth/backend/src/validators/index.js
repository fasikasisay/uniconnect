const { body, param, query, validationResult } = require('express-validator');

// Runs after a validator chain; returns 422 with field-level errors.
const validate = (req, res, next) => {
  const result = validationResult(req);
  if (result.isEmpty()) return next();
  const errors = {};
  for (const e of result.array()) if (!errors[e.path]) errors[e.path] = e.msg;
  return res.status(422).json({ success: false, message: 'Validation failed', errors });
};

const password = (field = 'password') =>
  body(field)
    .isString().withMessage('Password is required')
    .isLength({ min: 8, max: 72 }).withMessage('Password must be 8-72 characters')
    .matches(/[a-z]/).withMessage('Password needs a lowercase letter')
    .matches(/[A-Z]/).withMessage('Password needs an uppercase letter')
    .matches(/\d/).withMessage('Password needs a digit');

const name = (field, label) =>
  body(field).isString().trim().isLength({ min: 1, max: 50 }).withMessage(`${label} is required (max 50 chars)`)
    .matches(/^[\p{L}\p{M}' .-]+$/u).withMessage(`${label} contains invalid characters`);

const optionalText = (field, max) =>
  body(field).optional({ values: 'falsy' }).isString().trim().isLength({ max }).withMessage(`${field} must be at most ${max} chars`);

const phone = () =>
  body('phone').optional({ values: 'falsy' }).trim().matches(/^\+?[0-9 ()-]{7,20}$/).withMessage('Invalid phone number');

const registerRules = [
  name('firstName', 'First name'),
  name('lastName', 'Last name'),
  body('email').isString().trim().isEmail().withMessage('Valid email is required').isLength({ max: 255 }).normalizeEmail({ gmail_remove_dots: false }),
  password(),
  body('role').optional().isIn(['student', 'lecturer', 'admin']).withMessage('Role must be student, lecturer or admin'),
  optionalText('universityId', 50),
  optionalText('department', 100),
  body('adminCode').optional({ values: 'falsy' }).isString(),
];

const loginRules = [
  body('email').isString().trim().isEmail().withMessage('Valid email is required').normalizeEmail({ gmail_remove_dots: false }),
  body('password').isString().notEmpty().withMessage('Password is required'),
];

const profileRules = [
  name('firstName', 'First name').optional(),
  name('lastName', 'Last name').optional(),
  optionalText('universityId', 50),
  optionalText('department', 100),
  optionalText('bio', 1000),
  phone(),
  body('avatarUrl').optional({ values: 'falsy' }).trim().isURL({ protocols: ['http', 'https'], require_protocol: true }).isLength({ max: 500 }).withMessage('avatarUrl must be an http(s) URL'),
];

const changePasswordRules = [
  body('currentPassword').isString().notEmpty().withMessage('Current password is required'),
  password('newPassword'),
  body('confirmPassword').custom((v, { req }) => v === req.body.newPassword).withMessage('Passwords do not match'),
];

const adminCreateRules = [
  ...registerRules,
  body('role').isIn(['student', 'lecturer', 'admin']).withMessage('Role must be student, lecturer or admin'),
];

const idParam = [param('id').isInt({ min: 1 }).withMessage('Invalid user id').toInt()];
const roleRules = [...idParam, body('role').isIn(['student', 'lecturer', 'admin']).withMessage('Role must be student, lecturer or admin')];
const statusRules = [...idParam, body('isActive').isBoolean({ strict: true }).withMessage('isActive must be true or false')];
const listRules = [
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  query('role').optional().isIn(['student', 'lecturer', 'admin']),
];

module.exports = {
  validate, registerRules, loginRules, profileRules, changePasswordRules,
  adminCreateRules, idParam, roleRules, statusRules, listRules,
};
