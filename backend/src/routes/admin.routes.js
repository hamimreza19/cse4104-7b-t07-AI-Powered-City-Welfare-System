const router = require('express').Router();
const validate = require('../middleware/validate');
const { authenticate, adminOnly } = require('../middleware/auth');
const v = require('../validators/admin.validator');
const c = require('../controllers/admin.controller');

router.use(authenticate, adminOnly);

router.get('/dashboard', c.dashboard);
router.get('/logs', validate(v.logsQuerySchema, 'query'), c.listLogs);

module.exports = router;