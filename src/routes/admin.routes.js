const router = require('express').Router();
const validate = require('../middleware/validate');
const { authenticate, adminOnly } = require('../middleware/auth');
const { idParamSchema } = require('../validators/common.validator');
const v = require('../validators/admin.validator');
const c = require('../controllers/admin.controller');

router.use(authenticate, adminOnly);

router.get('/dashboard', c.dashboard);
router.get('/logs', validate(v.logsQuerySchema, 'query'), c.listLogs);
router.get('/users', c.listUsers);
router.patch(
  '/users/:id/role',
  validate(idParamSchema, 'params'),
  validate(v.updateUserRoleSchema),
  c.updateUserRole
);
router.patch(
  '/users/:id/status',
  validate(idParamSchema, 'params'),
  validate(v.updateUserStatusSchema),
  c.updateUserStatus
);
router.delete('/users/:id', validate(idParamSchema, 'params'), c.deleteUser);

module.exports = router;