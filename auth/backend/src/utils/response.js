// Consistent API envelope used across the auth module (other modules should reuse it):
//   success: { success: true,  message, data }
//   failure: { success: false, message, errors? }
const ok = (res, data = null, message = 'OK', status = 200) =>
  res.status(status).json({ success: true, message, data });

const fail = (res, status, message, errors) => {
  const body = { success: false, message };
  if (errors) body.errors = errors;
  return res.status(status).json(body);
};

class AppError extends Error {
  constructor(status, message, errors) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

module.exports = { ok, fail, AppError };
