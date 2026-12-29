const router = require('express').Router();
const ctrl = require('../controllers/userController');
const { authenticate, authorize } = require('../middleware/authMiddleware');
const v = require('../validators');

router.use(authenticate);

// Any logged-in user (own account). Declared BEFORE '/:id' so 'profile' isn't read as an id.
router.get('/profile', ctrl.getProfile);
router.put('/profile', v.profileRules, v.validate, ctrl.updateProfile);
router.put('/change-password', v.changePasswordRules, v.validate, ctrl.changePassword);

// Administrator only
router.get('/', authorize('admin'), v.listRules, v.validate, ctrl.listUsers);
router.post('/', authorize('admin'), v.adminCreateRules, v.validate, ctrl.createUser);
router.get('/:id', authorize('admin'), v.idParam, v.validate, ctrl.getUser);
router.patch('/:id/role', authorize('admin'), v.roleRules, v.validate, ctrl.updateRole);
router.patch('/:id/status', authorize('admin'), v.statusRules, v.validate, ctrl.updateStatus);
router.delete('/:id', authorize('admin'), v.idParam, v.validate, ctrl.deleteUser);

module.exports = router;
