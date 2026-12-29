const pool = require('../config/db');
const { verifyToken } = require('../utils/token');
const { fail } = require('../utils/response');

/**
 * authenticate: requires `Authorization: Bearer <jwt>`.
 * - verifies signature/expiry
 * - rejects tokens revoked by logout
 * - re-reads the user so deactivated users and role changes take effect immediately
 * - rejects tokens issued before the last password change
 * Sets req.user = { id, role, email, firstName, lastName } and req.token = { jti, exp }.
 */
const authenticate = async (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) return fail(res, 401, 'Authentication required');

    let payload;
    try {
      payload = verifyToken(token);
    } catch (e) {
      const msg = e.name === 'TokenExpiredError' ? 'Session expired, please log in again' : 'Invalid token';
      return fail(res, 401, msg);
    }

    const [revoked] = await pool.query('SELECT 1 FROM token_blacklist WHERE jti = ?', [payload.jti]);
    if (revoked.length) return fail(res, 401, 'Token has been revoked, please log in again');

    const [rows] = await pool.query(
      `SELECT id, email, first_name, last_name, role, is_active,
              UNIX_TIMESTAMP(password_changed_at) AS pw_changed
         FROM users WHERE id = ?`,
      [payload.sub]
    );
    const user = rows[0];
    if (!user) return fail(res, 401, 'User no longer exists');
    if (!user.is_active) return fail(res, 403, 'Account is deactivated');
    if (user.pw_changed && payload.iat < Math.floor(user.pw_changed)) {
      return fail(res, 401, 'Password was changed, please log in again');
    }

    req.user = {
      id: user.id,
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      role: user.role, // always the current DB role, not the one in the token
    };
    req.token = { jti: payload.jti, exp: payload.exp };
    next();
  } catch (err) {
    next(err);
  }
};

/** authorize('admin', 'lecturer'): use after authenticate. */
const authorize = (...roles) => (req, res, next) => {
  if (!req.user) return fail(res, 401, 'Authentication required');
  if (!roles.includes(req.user.role)) return fail(res, 403, 'You do not have permission to perform this action');
  next();
};

/** Allows the resource owner (req.params[param]) or any of the given roles. */
const authorizeSelfOr = (param, ...roles) => (req, res, next) => {
  if (!req.user) return fail(res, 401, 'Authentication required');
  if (req.user.id === Number(req.params[param]) || roles.includes(req.user.role)) return next();
  return fail(res, 403, 'You do not have permission to access this resource');
};

module.exports = { authenticate, authorize, authorizeSelfOr };
