const router = require('express').Router();
const validate = require('../middleware/validate');
const { authenticate, citizenOnly, moderatorUp } = require('../middleware/auth');
const { uploadImages } = require('../middleware/upload');
const v = require('../validators/cityReport.validator');
const controller = require('../controllers/cityReport.controller');

router.use(authenticate);

// Citizen: the photo goes in the "photo" field. The upload runs first so the text fields are readable.
router.post('/', citizenOnly, ...uploadImages('photo', 1), validate(v.createCityReportSchema), controller.create);

// Citizen sees own reports, moderator sees all
router.get('/', validate(v.listQuerySchema, 'query'), controller.list);

// "summary" must come before "/:id"
router.get('/summary', moderatorUp, validate(v.summaryQuerySchema, 'query'), controller.summary);
router.get('/:id', validate(v.idParamSchema, 'params'), controller.detail);

// Moderator or administrator
router.post('/:id/analyze', moderatorUp, validate(v.idParamSchema, 'params'), controller.analyze);
router.patch(
  '/:id/status',
  moderatorUp,
  validate(v.idParamSchema, 'params'),
  ...uploadImages('proof_photo', 1),
  validate(v.updateStatusSchema),
  controller.updateStatus
);
router.post('/:id/forward', moderatorUp, validate(v.idParamSchema, 'params'), validate(v.forwardSchema), controller.forward);
router.delete(
  '/:id',
  moderatorUp,
  validate(v.idParamSchema, 'params'),
  validate(v.removeQuerySchema, 'query'),
  controller.remove
);

module.exports = router;