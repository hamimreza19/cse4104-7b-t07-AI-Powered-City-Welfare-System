const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/map.service');

const getMap = asyncHandler(async (req, res) => res.json({ success: true, data: await service.getMap(req.validated.query) }));

module.exports = { getMap };