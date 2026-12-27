const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/news.service');

const list = asyncHandler(async (req, res) => res.json(await service.listPublic(req.validated.query)));
const review = asyncHandler(async (req, res) => res.json(await service.listForReview(req.validated.query)));
const create = asyncHandler(async (req, res) =>
  res.status(201).json({ success: true, message: 'News added.', data: await service.createNews(req.user, req.validated.body) }));
const decide = asyncHandler(async (req, res) =>
  res.json({ success: true, message: 'News reviewed.', data: await service.reviewNews(req.user, req.validated.params.id, req.validated.body) }));
const remove = asyncHandler(async (req, res) => {
  await service.removeNews(req.user, req.validated.params.id, req.validated.query.reason);
  res.json({ success: true, message: 'News removed.' });
});
const collect = asyncHandler(async (req, res) => res.json({ success: true, data: await service.collectNow() }));

module.exports = { list, review, create, decide, remove, collect };