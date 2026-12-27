const router = require('express').Router();
const validate = require('../middleware/validate');
const { authenticate, citizenOnly } = require('../middleware/auth');
const { updateProfileSchema, submissionsQuerySchema } = require('../validators/user.validator');
const controller = require('../controllers/user.controller');

// Every /users route needs a login
router.use(authenticate);

router.get('/profile', controller.getProfile);
router.put('/profile', validate(updateProfileSchema), controller.updateProfile);
router.get('/my-submissions', citizenOnly, validate(submissionsQuerySchema, 'query'), controller.mySubmissions);

module.exports = router;