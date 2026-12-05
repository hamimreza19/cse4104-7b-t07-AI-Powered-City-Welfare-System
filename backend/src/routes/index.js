const router = require('express').Router();

router.use('/health', require('./health.routes'));
router.use('/auth', require('./auth.routes'));
router.use('/users', require('./user.routes'));
router.use('/areas', require('./area.routes'));

// Added in later steps:
// router.use('/waterlogging', require('./waterlogging.routes'));
// router.use('/outages', require('./outage.routes'));

module.exports = router;