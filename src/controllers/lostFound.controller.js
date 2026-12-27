const asyncHandler = require('../utils/asyncHandler');
const items = require('../services/lostFound.service');
const claims = require('../services/claim.service');
const moderation = require('../services/lostFoundModeration.service');

const ok = (res, data, message, status = 200) => res.status(status).json({ success: true, ...(message ? { message } : {}), data });

// ---- items ----
const createItem = asyncHandler(async (req, res) =>
  ok(res, await items.createItem(req.user.id, req.validated.body, req.images || []), 'Item posted.', 201));
const listItems = asyncHandler(async (req, res) => res.json(await items.listItems(req.validated.query)));
const getItem = asyncHandler(async (req, res) => ok(res, await items.getItem(req.user, req.validated.params.id)));
const updateItem = asyncHandler(async (req, res) =>
  ok(res, await items.updateItem(req.user, req.validated.params.id, req.validated.body, req.images || []), 'Item updated.'));
const closeItem = asyncHandler(async (req, res) => ok(res, await items.closeItem(req.user, req.validated.params.id), 'Post closed.'));
const deleteItem = asyncHandler(async (req, res) => {
  await items.deleteItem(req.user, req.validated.params.id);
  res.json({ success: true, message: 'Post deleted.' });
});
const listMatches = asyncHandler(async (req, res) => ok(res, await items.listMatches(req.user, req.validated.params.id)));

// ---- claims ----
const createClaim = asyncHandler(async (req, res) =>
  ok(res, await claims.createClaim(req.user, req.validated.params.id, req.validated.body, req.images || []), 'Claim submitted.', 201));
const listClaims = asyncHandler(async (req, res) => ok(res, await claims.listClaims(req.user, req.validated.params.id)));
const reviewClaim = asyncHandler(async (req, res) =>
  ok(res, await claims.reviewClaim(req.user, req.validated.params.id, req.validated.body), 'Claim updated and notifications sent.'));
const myClaims = asyncHandler(async (req, res) => ok(res, await claims.myClaims(req.user)));
const reportItem = asyncHandler(async (req, res) =>
  ok(res, await claims.reportItem(req.user, req.validated.params.id, req.validated.body), 'Report recorded.', 201));

// ---- moderation ----
const queue = asyncHandler(async (req, res) => res.json(await moderation.queue(req.validated.query)));
const removeItem = asyncHandler(async (req, res) => {
  await moderation.removeItem(req.user.id, req.validated.params.id, req.validated.query.reason);
  res.json({ success: true, message: 'Post removed and the action was logged.' });
});

module.exports = {
  createItem, listItems, getItem, updateItem, closeItem, deleteItem, listMatches,
  createClaim, listClaims, reviewClaim, myClaims, reportItem, queue, removeItem,
};