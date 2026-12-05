const asyncHandler = require('../utils/asyncHandler');
const userService = require('../services/user.service');
const { getPagination, paginated } = require('../utils/pagination');

const getProfile = asyncHandler(async (req, res) => {
  const data = await userService.getProfile(req.user.id);
  res.json({ success: true, data });
});

const updateProfile = asyncHandler(async (req, res) => {
  const data = await userService.updateProfile(req.user.id, req.validated.body);
  res.json({ success: true, message: 'Profile updated successfully.', data });
});

const mySubmissions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const { type, status } = req.validated.query;
  const { items, total } = await userService.listSubmissions(req.user.id, { type, status, skip, limit });
  res.json(paginated(items, total, page, limit));
});

module.exports = { getProfile, updateProfile, mySubmissions };