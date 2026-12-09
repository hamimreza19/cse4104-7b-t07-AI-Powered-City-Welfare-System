const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/admin.service');

const dashboard = asyncHandler(async (req, res) => res.json({ success: true, data: await service.dashboard() }));
const listLogs = asyncHandler(async (req, res) => res.json(await service.listLogs(req.validated.query)));

module.exports = { dashboard, listLogs };