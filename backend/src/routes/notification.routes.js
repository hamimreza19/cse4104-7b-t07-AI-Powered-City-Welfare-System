const router = require('express').Router();
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const v = require('../validators/notification.validator');
const c = require('../controllers/notification.controller');

// Every role has its own notifications
router.use(authenticate);

router.get('/', validate(v.listQuerySchema, 'query'), c.list);
router.get('/unread-count', c.unreadCount); // before "/:id"
router.patch('/read-all', c.markAllRead); // before "/:id"
router.patch('/:id/read', validate(v.idParamSchema, 'params'), c.markRead);
router.delete('/:id', validate(v.idParamSchema, 'params'), c.remove);

module.exports = router;