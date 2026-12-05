const router = require('express').Router();
const validate = require('../middleware/validate');
const { authenticate, citizenOnly } = require('../middleware/auth');
const { subscribeSchema, areaParamSchema, topicQuerySchema } = require('../validators/area.validator');
const controller = require('../controllers/area.controller');

// Public: the list of Khulna areas
router.get('/', controller.list);

// Citizen only
router.get('/subscriptions', authenticate, citizenOnly, controller.mine);
router.post('/subscribe', authenticate, citizenOnly, validate(subscribeSchema), controller.subscribe);
router.delete(
  '/subscribe/:areaId',
  authenticate,
  citizenOnly,
  validate(areaParamSchema, 'params'),
  validate(topicQuerySchema, 'query'),
  controller.unsubscribe
);

module.exports = router;