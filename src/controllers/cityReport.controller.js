const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/cityReport.service');

const create = asyncHandler(async (req, res) => {
  const data = await service.createReport(req.user.id, req.validated.body, req.images || []);
  res.status(201).json({ success: true, message: 'Report submitted. You can track its status here.', data });
});

const list = asyncHandler(async (req, res) => {
  res.json(await service.listReports(req.user, req.validated.query));
});

const summary = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.summary(req.validated.query) });
});

const detail = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.getReport(req.user, req.validated.params.id) });
});

const analyze = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.analyzeAgain(req.validated.params.id) });
});

const updateStatus = asyncHandler(async (req, res) => {
  const proof = req.images && req.images[0];
  const data = await service.updateStatus(req.user.id, req.validated.params.id, req.validated.body, proof);
  res.json({ success: true, message: 'Status updated and the citizen was notified.', data });
});

const forward = asyncHandler(async (req, res) => {
  const data = await service.forwardReport(req.user.id, req.validated.params.id, req.validated.body);
  res.json({ success: true, message: 'Report forwarded.', data });
});

const remove = asyncHandler(async (req, res) => {
  await service.removeSpam(req.user.id, req.validated.params.id, req.validated.query.reason);
  res.json({ success: true, message: 'Report removed as spam.' });
});

module.exports = { create, list, summary, detail, analyze, updateStatus, forward, remove };