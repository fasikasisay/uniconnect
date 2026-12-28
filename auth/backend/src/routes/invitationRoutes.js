const router = require('express').Router();
const teamCtrl = require('../controllers/teamController');
const { authenticate } = require('../middleware/authMiddleware');
const { validate } = require('../validators');
const v = require('../validators/projectValidators');

router.use(authenticate);

// Step 4: logged-in user's own invitations
router.get('/', v.invitationStatusQuery, validate, teamCtrl.listMyInvitations);
router.post('/:invitationId/respond', v.respondInvitationRules, validate, teamCtrl.respondToInvitation);

module.exports = router;
