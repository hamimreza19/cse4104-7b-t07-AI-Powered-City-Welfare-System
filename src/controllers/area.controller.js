const asyncHandler = require('../utils/asyncHandler');
const areaService = require('../services/area.service');

const list = asyncHandler(async (req, res) => {
  const data = await areaService.listAreas();
  res.json({ success: true, data });
});

const subscribe = asyncHandler(async (req, res) => {
  const data = await areaService.subscribe(req.user.id, req.validated.body);
  res.status(201).json({ success: true, message: 'Subscribed successfully.', data });
});

const unsubscribe = asyncHandler(async (req, res) => {
  const { areaId } = req.validated.params;
  const { topic } = req.validated.query;
  await areaService.unsubscribe(req.user.id, areaId, topic);
  res.json({ success: true, message: 'Unsubscribed successfully.' });
});

const mine = asyncHandler(async (req, res) => {
  const data = await areaService.mySubscriptions(req.user.id);
  res.json({ success: true, data });
});

module.exports = { list, subscribe, unsubscribe, mine };