const router = require('express').Router();
const validate = require('../middleware/validate');
const v = require('../validators/map.validator');
const c = require('../controllers/map.controller');

// Public: visitors can see the map without logging in
router.get('/', validate(v.mapQuerySchema, 'query'), c.getMap);

module.exports = router;