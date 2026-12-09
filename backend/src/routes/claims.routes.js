const router = require('express').Router();
const validate = require('../middleware/validate');
const { authenticate, citizenOnly } = require('../middleware/auth');
const v = require('../validators/lostFound.validator');
const c = require('../controllers/lostFound.controller');

router.use(authenticate);

// "mine" must come before "/:id"
router.get('/mine', citizenOnly, c.myClaims);

// The poster (citizen) or a moderator. The service checks which one it is.
router.patch('/:id', validate(v.idParamSchema, 'params'), validate(v.reviewClaimSchema), c.reviewClaim);

module.exports = router;