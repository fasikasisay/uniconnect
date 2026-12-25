const config = require('../config');
const { AppError } = require('../utils/response');

const notFound = (req, res) =>
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  if (err instanceof AppError) {
    return res.status(err.status).json({ success: false, message: err.message, ...(err.errors && { errors: err.errors }) });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, message: 'Malformed JSON body' });
  }
  if (err.code === 'ER_DUP_ENTRY') {
    const field = /uq_users_email|email/.test(err.message) ? 'email' : /university_id/.test(err.message) ? 'universityId' : 'value';
    return res.status(409).json({ success: false, message: `${field} is already in use`, errors: { [field]: 'Already in use' } });
  }
  console.error(err);
  return res.status(500).json({
    success: false,
    message: 'Internal server error',
    ...(config.env !== 'production' && { detail: err.message }),
  });
};

module.exports = { notFound, errorHandler };
