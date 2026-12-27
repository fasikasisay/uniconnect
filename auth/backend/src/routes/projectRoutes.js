const router = require('express').Router();
const ctrl = require('../controllers/projectController');
const { authenticate, authorize } = require('../middleware/authMiddleware');
const { validate } = require('../validators');
const v = require('../validators/projectValidators');

router.use(authenticate);

// Step 1: create and list projects
router.post('/', authorize('student', 'lecturer'), v.createProjectRules, validate, ctrl.createProject);
router.get('/', v.listProjectsRules, validate, ctrl.listProjects);

module.exports = router;
