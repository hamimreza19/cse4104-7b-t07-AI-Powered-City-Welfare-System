const router = require('express').Router();
const validate = require('../middleware/validate');
const { authenticate, moderatorUp } = require('../middleware/auth');
const v = require('../validators/lostFound.validator');
const c = require('../controllers/lostFound.controller');

router.use(authenticate, moderatorUp);

router.get('/items', validate(v.moderationQuerySchema, 'query'), c.queue);
router.delete('/items/:id', validate(v.idParamSchema, 'params'), validate(v.removeItemQuerySchema, 'query'), c.removeItem);

module.exports = router;