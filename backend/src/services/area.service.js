const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const { serializeArea, serializeSubscription } = require('../utils/serializers');

const TOPICS = ['waterlogging', 'outage'];

async function listAreas() {
  const areas = await prisma.area.findMany({
    orderBy: { nameEn: 'asc' },
    select: { id: true, nameEn: true, nameBn: true, latitude: true, longitude: true },
  });
  return areas.map(serializeArea);
}

// Subscribing twice is harmless: duplicates are skipped (unique user + area + topic)
async function subscribe(userId, { area_id, topic }) {
  const area = await prisma.area.findUnique({ where: { id: area_id }, select: { id: true } });
  if (!area) throw new AppError('Area not found.', 404, 'AREA_NOT_FOUND');

  const topics = topic ? [topic] : TOPICS;

  await prisma.areaSubscription.createMany({
    data: topics.map((t) => ({ userId, areaId: area_id, topic: t })),
    skipDuplicates: true,
  });

  const rows = await prisma.areaSubscription.findMany({
    where: { userId, areaId: area_id, topic: { in: topics } },
    orderBy: { topic: 'asc' },
  });
  return rows.map(serializeSubscription);
}

async function unsubscribe(userId, areaId, topic) {
  const where = { userId, areaId, ...(topic ? { topic } : {}) };
  const { count } = await prisma.areaSubscription.deleteMany({ where });
  if (count === 0) {
    throw new AppError('You are not subscribed to this area.', 404, 'NOT_SUBSCRIBED');
  }
}

async function mySubscriptions(userId) {
  const rows = await prisma.areaSubscription.findMany({
    where: { userId },
    orderBy: [{ areaId: 'asc' }, { topic: 'asc' }],
    include: { area: { select: { nameEn: true, nameBn: true } } },
  });
  return rows.map(serializeSubscription);
}

module.exports = { listAreas, subscribe, unsubscribe, mySubscriptions };