const router = require('express').Router();

router.use('/health', require('./health.routes'));

// Added in later steps:
// router.use('/auth', require('./auth.routes'));
// router.use('/users', require('./user.routes'));

module.exports = router;