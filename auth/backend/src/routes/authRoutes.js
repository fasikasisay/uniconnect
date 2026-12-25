const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const ctrl = require('../controllers/authController');
const { authenticate } = require('../middleware/authMiddleware');
const { validate, registerRules, loginRules } = require('../validators');

// Brute-force protection on credential endpoints. Disabled when NODE_ENV=test.
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { success: false, message: 'Too many attempts, please try again later' },
});

// express 5 forwards rejected promises to the error handler, so no try/catch wrappers are needed.
router.post('/register', limiter, registerRules, validate, ctrl.register);
router.post('/login', limiter, loginRules, validate, ctrl.login);
router.post('/logout', authenticate, ctrl.logout);
router.get('/me', authenticate, ctrl.me);

module.exports = router;
