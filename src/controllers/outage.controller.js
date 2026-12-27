const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/outage.service');
const { getPagination, paginated } = require('../utils/pagination');

// ---- official notices

const list = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const { items, total } = await service.listPublic({ ...req.validated.query, skip, limit });
  res.json(paginated(items, total, page, limit));
});

const listManage = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const { items, total } = await service.listManage({ ...req.validated.query, skip, limit });
  res.json(paginated(items, total, page, limit));
});

const getOne = asyncHandler(async (req, res) => {
  const data = await service.getPublic(req.validated.params.id);
  res.json({ success: true, data });
});

const create = asyncHandler(async (req, res) => {
  const data = await service.create(req.user, req.validated.body);
  res.status(201).json({ success: true, message: 'Draft notice created. Publish it to alert subscribers.', data });
});

const update = asyncHandler(async (req, res) => {
  const data = await service.update(req.validated.params.id, req.user, req.validated.body);
  res.json({ success: true, message: 'Notice updated.', data });
});

const publish = asyncHandler(async (req, res) => {
  const data = await service.publish(req.validated.params.id, req.user);
  res.json({ success: true, message: `Notice published. ${data.alerts_sent} alert(s) sent.`, data });
});

const cancel = asyncHandler(async (req, res) => {
  const data = await service.cancel(req.validated.params.id, req.user, req.validated.body.reason);
  res.json({ success: true, message: 'Notice cancelled.', data });
});

const restore = asyncHandler(async (req, res) => {
  const data = await service.restore(req.validated.params.id, req.user);
  res.json({ success: true, message: `Marked as restored. ${data.alerts_sent} alert(s) sent.`, data });
});

const extract = asyncHandler(async (req, res) => {
  const data = await service.extractFromText(req.validated.body.notice_text);
  res.json({ success: true, data });
});

// ---- citizen observations

const createObservation = asyncHandler(async (req, res) => {
  const data = await service.createObservation(req.user.id, req.validated.body);
  res.status(201).json({
    success: true,
    message: 'Thank you. Your report is shown as an unconfirmed observation.',
    data,
  });
});

const listObservations = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const { items, total, clusters, window_hours } = await service.listObservations({
    ...req.validated.query,
    skip,
    limit,
  });
  res.json({ ...paginated(items, total, page, limit), clusters, window_hours });
});

const patterns = asyncHandler(async (req, res) => {
  const data = await service.patterns(req.validated.query);
  res.json({ success: true, data });
});

module.exports = {
  list,
  listManage,
  getOne,
  create,
  update,
  publish,
  cancel,
  restore,
  extract,
  createObservation,
  listObservations,
  patterns,
};