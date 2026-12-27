const router = require('express').Router();
const validate = require('../middleware/validate');
const { authenticate, citizenOnly, adminOnly } = require('../middleware/auth');
const { createLimiter } = require('../middleware/rateLimiter');
const { idParamSchema } = require('../validators/common.validator');
const {
  listQuerySchema,
  manageQuerySchema,
  noticeSchema,
  cancelSchema,
  extractSchema,
  observationListQuerySchema,
  createObservationSchema,
  patternsQuerySchema,
} = require('../validators/outage.validator');
const controller = require('../controllers/outage.controller');

// At most 10 observations per hour from one address (protects against spam)
const observationLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  message: 'You have sent too many outage reports. Please try again later.',
});

// The AI service is an outside call, so it is limited too
const extractLimiter = createLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  message: 'Too many requests. Please wait a few minutes.',
});

// ---- Public. The fixed paths (/observations, /patterns, /manage) stay ABOVE '/:id'.
router.get('/', validate(listQuerySchema, 'query'), controller.list);
router.get('/observations', validate(observationListQuerySchema, 'query'), controller.listObservations);

// ---- Citizen
router.post(
  '/observations',
  authenticate,
  citizenOnly,
  observationLimiter,
  validate(createObservationSchema),
  controller.createObservation
);

// ---- Administrator
router.get('/patterns', authenticate, adminOnly, validate(patternsQuerySchema, 'query'), controller.patterns);
router.get('/manage', authenticate, adminOnly, validate(manageQuerySchema, 'query'), controller.listManage);
router.post('/extract', authenticate, adminOnly, extractLimiter, validate(extractSchema), controller.extract);
router.post('/', authenticate, adminOnly, validate(noticeSchema), controller.create);

router.get('/:id', validate(idParamSchema, 'params'), controller.getOne);
router.put(
  '/:id',
  authenticate,
  adminOnly,
  validate(idParamSchema, 'params'),
  validate(noticeSchema),
  controller.update
);
router.patch('/:id/publish', authenticate, adminOnly, validate(idParamSchema, 'params'), controller.publish);
router.patch(
  '/:id/cancel',
  authenticate,
  adminOnly,
  validate(idParamSchema, 'params'),
  validate(cancelSchema),
  controller.cancel
);
router.patch('/:id/restore', authenticate, adminOnly, validate(idParamSchema, 'params'), controller.restore);

module.exports = router;