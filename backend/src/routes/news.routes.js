const router = require('express').Router();
const validate = require('../middleware/validate');
const { authenticate, moderatorUp } = require('../middleware/auth');
const v = require('../validators/news.validator');
const c = require('../controllers/news.controller');

// Public: verified news only
router.get('/', validate(v.listQuerySchema, 'query'), c.list);

// Moderator or administrator. "review" and "collect" are fixed words, so they sit before "/:id".
router.get('/review', authenticate, moderatorUp, validate(v.reviewListSchema, 'query'), c.review);
router.post('/collect', authenticate, moderatorUp, c.collect);
router.post('/', authenticate, moderatorUp, validate(v.createNewsSchema), c.create);
router.patch('/:id/review', authenticate, moderatorUp, validate(v.idParamSchema, 'params'), validate(v.reviewSchema), c.decide);
router.delete('/:id', authenticate, moderatorUp, validate(v.idParamSchema, 'params'), validate(v.removeQuerySchema, 'query'), c.remove);

module.exports = router;