const router = require('express').Router();
const validate = require('../middleware/validate');
const { authenticate, citizenOnly, moderatorUp } = require('../middleware/auth');
const { uploadImages } = require('../middleware/upload');
const { idParamSchema } = require('../validators/common.validator');
const v = require('../validators/waterlogging.validator');
const controller = require('../controllers/waterlogging.controller');

router.get('/', validate(v.listQuerySchema, 'query'), controller.list);
router.get('/map', validate(v.mapQuerySchema, 'query'), controller.map);
router.post(
  '/',
  authenticate,
  citizenOnly,
  ...uploadImages('photo', 1),
  validate(v.createReportSchema),
  controller.create
);
router.patch(
  '/:id/verify',
  authenticate,
  moderatorUp,
  validate(idParamSchema, 'params'),
  validate(v.verifySchema),
  controller.verify
);
router.patch(
  '/:id/merge',
  authenticate,
  moderatorUp,
  validate(idParamSchema, 'params'),
  validate(v.mergeSchema),
  controller.merge
);
router.delete(
  '/:id',
  authenticate,
  moderatorUp,
  validate(idParamSchema, 'params'),
  validate(v.removeQuerySchema, 'query'),
  controller.remove
);

module.exports = router;
