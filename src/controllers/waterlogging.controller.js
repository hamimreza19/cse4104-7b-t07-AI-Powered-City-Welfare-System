const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/waterlogging.service');
const { getPagination } = require('../utils/pagination');

const list = asyncHandler(async (req, res) => {
  const { page, limit } = getPagination(req.validated.query);
  const data = await service.listReports({ ...req.validated.query, page, limit });
  res.json(data);
});

const map = asyncHandler(async (req, res) => {
  res.json(await service.mapMarkers(req.validated.query));
});

const create = asyncHandler(async (req, res) => {
  const data = await service.createReport(req.user.id, req.validated.body, req.images || []);
  res.status(201).json({ success: true, message: 'Waterlogging report submitted.', data });
});

const verify = asyncHandler(async (req, res) => {
  const data = await service.verifyReport(req.user.id, req.validated.params.id, req.validated.body);
  res.json({ success: true, data });
});

const merge = asyncHandler(async (req, res) => {
  const data = await service.mergeReport(req.user.id, req.validated.params.id, req.validated.body);
  res.json({ success: true, data });
});

const remove = asyncHandler(async (req, res) => {
  await service.removeReport(req.user.id, req.validated.params.id, req.validated.query.reason);
  res.json({ success: true, message: 'Waterlogging report removed.' });
});

module.exports = { list, map, create, verify, merge, remove };
