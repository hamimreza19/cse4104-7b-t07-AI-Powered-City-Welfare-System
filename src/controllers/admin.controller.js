const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/admin.service');

const dashboard = asyncHandler(async (req, res) => res.json({ success: true, data: await service.dashboard() }));
const listLogs = asyncHandler(async (req, res) => res.json(await service.listLogs(req.validated.query)));
const listUsers = asyncHandler(async (req, res) => res.json(await service.listUsers()));
const updateUserRole = asyncHandler(async (req, res) => res.json({
  success: true,
  data: await service.updateUserRole(req.user.id, req.validated.params.id, req.validated.body.role),
}));
const updateUserStatus = asyncHandler(async (req, res) => res.json({
  success: true,
  data: await service.updateUserStatus(req.user.id, req.validated.params.id, req.validated.body.is_active),
}));
const deleteUser = asyncHandler(async (req, res) => res.json({
  success: true,
  data: await service.deleteUser(req.user.id, req.validated.params.id),
}));

module.exports = { dashboard, listLogs, listUsers, updateUserRole, updateUserStatus, deleteUser };