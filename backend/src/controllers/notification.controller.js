const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/notification.service');

const list = asyncHandler(async (req, res) => res.json(await service.list(req.user.id, req.validated.query)));
const unreadCount = asyncHandler(async (req, res) => res.json({ success: true, data: await service.unreadCount(req.user.id) }));
const markRead = asyncHandler(async (req, res) =>
  res.json({ success: true, data: await service.markRead(req.user.id, req.validated.params.id) }));
const markAllRead = asyncHandler(async (req, res) =>
  res.json({ success: true, message: 'All notifications marked as read.', data: await service.markAllRead(req.user.id) }));
const remove = asyncHandler(async (req, res) => {
  await service.remove(req.user.id, req.validated.params.id);
  res.json({ success: true, message: 'Notification deleted.' });
});

module.exports = { list, unreadCount, markRead, markAllRead, remove };