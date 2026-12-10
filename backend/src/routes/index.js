const router = require('express').Router();

router.use('/health', require('./health.routes'));
router.use('/auth', require('./auth.routes'));
router.use('/users', require('./user.routes'));
router.use('/areas', require('./area.routes'));
router.use('/waterlogging', require('./waterlogging.routes'));
router.use('/news', require('./news.routes'));
router.use('/city-reports', require('./cityReport.routes'));
router.use('/outages', require('./outage.routes'));
router.use('/items', require('./items.routes'));
router.use('/claims', require('./claims.routes'));
router.use('/moderation', require('./lostFoundModeration.routes'));
router.use('/notifications', require('./notification.routes'));
router.use('/map', require('./map.routes'));
router.use('/admin', require('./admin.routes'));
router.use('/outages', require('./outage.routes'));
router.use('/news', require('./news.routes'));

// Added in later steps:
// router.use('/city-reports', require('./cityReport.routes'));

module.exports = router;