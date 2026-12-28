const router = require('express').Router();
const ctrl = require('../controllers/projectController');
const teamCtrl = require('../controllers/teamController');
const { authenticate, authorize } = require('../middleware/authMiddleware');
const { validate } = require('../validators');
const v = require('../validators/projectValidators');

router.use(authenticate);

// Fixed routes must be declared BEFORE '/:id'.
router.get('/supervisors', v.supervisorListRules, validate, ctrl.listSupervisors);

// Step 1: create and list projects
router.post('/', authorize('student', 'lecturer'), v.createProjectRules, validate, ctrl.createProject);
router.get('/', v.listProjectsRules, validate, ctrl.listProjects);

// Step 2: view, edit, supervisor, resubmit, review, soft delete
router.get('/:id', v.projectIdParam, validate, ctrl.getProject);
router.put('/:id', v.updateProjectRules, validate, ctrl.updateProject);
router.patch('/:id/supervisor', v.setSupervisorRules, validate, ctrl.setSupervisor);
router.post('/:id/resubmit', v.projectIdParam, validate, ctrl.resubmitProject);
router.post('/:id/review', v.reviewProjectRules, validate, ctrl.reviewProject);
router.delete('/:id', v.projectIdParam, validate, ctrl.deleteProject);

// Step 3: team view, rename team, remove member, leave team
router.get('/:id/team', v.projectIdParam, validate, teamCtrl.getTeam);
router.put('/:id/team', v.renameTeamRules, validate, teamCtrl.renameTeam);
router.delete('/:id/members/:userId', v.memberIdParam, validate, teamCtrl.removeMember);
router.post('/:id/leave', v.projectIdParam, validate, teamCtrl.leaveTeam);

// Step 4: project invitations
router.post('/:id/invitations', v.createInvitationRules, validate, teamCtrl.createInvitation);
router.get('/:id/invitations', v.listProjectInvitationsRules, validate, teamCtrl.listProjectInvitations);
router.patch('/:id/invitations/:invitationId/cancel', v.cancelInvitationRules, validate, teamCtrl.cancelInvitation);

module.exports = router;
