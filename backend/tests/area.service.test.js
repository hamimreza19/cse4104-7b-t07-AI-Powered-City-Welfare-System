process.env.JWT_SECRET = 'test-secret';

jest.mock('../src/config/prisma', () => ({
  area: { findMany: jest.fn(), findUnique: jest.fn() },
  areaSubscription: { createMany: jest.fn(), findMany: jest.fn(), deleteMany: jest.fn() },
}));

const prisma = require('../src/config/prisma');
const service = require('../src/services/area.service');

beforeEach(() => jest.resetAllMocks());

test('listAreas returns name_en, name_bn and numeric coordinates', async () => {
  prisma.area.findMany.mockResolvedValue([
    { id: 1, nameEn: 'Boyra', nameBn: 'বয়রা', latitude: '22.826000', longitude: '89.549000' },
    { id: 2, nameEn: 'Rupsha', nameBn: null, latitude: null, longitude: null },
  ]);
  const list = await service.listAreas();
  expect(list[0]).toEqual({ id: 1, name_en: 'Boyra', name_bn: 'বয়রা', latitude: 22.826, longitude: 89.549 });
  expect(list[1]).toEqual({ id: 2, name_en: 'Rupsha', name_bn: null, latitude: null, longitude: null });
  expect(prisma.area.findMany.mock.calls[0][0].orderBy).toEqual({ nameEn: 'asc' });
});

test('subscribe without a topic subscribes to both topics and skips duplicates', async () => {
  prisma.area.findUnique.mockResolvedValue({ id: 3 });
  prisma.areaSubscription.createMany.mockResolvedValue({ count: 2 });
  prisma.areaSubscription.findMany.mockResolvedValue([
    { id: 1, areaId: 3, topic: 'outage', createdAt: new Date('2026-01-01') },
    { id: 2, areaId: 3, topic: 'waterlogging', createdAt: new Date('2026-01-01') },
  ]);

  const r = await service.subscribe(4, { area_id: 3 });

  const call = prisma.areaSubscription.createMany.mock.calls[0][0];
  expect(call.skipDuplicates).toBe(true);
  expect(call.data).toEqual([
    { userId: 4, areaId: 3, topic: 'waterlogging' },
    { userId: 4, areaId: 3, topic: 'outage' },
  ]);
  expect(r).toHaveLength(2);
  expect(r[0]).toMatchObject({ area_id: 3, topic: 'outage' });
});

test('subscribe with one topic subscribes to only that topic', async () => {
  prisma.area.findUnique.mockResolvedValue({ id: 3 });
  prisma.areaSubscription.createMany.mockResolvedValue({ count: 1 });
  prisma.areaSubscription.findMany.mockResolvedValue([]);
  await service.subscribe(4, { area_id: 3, topic: 'outage' });
  expect(prisma.areaSubscription.createMany.mock.calls[0][0].data).toEqual([
    { userId: 4, areaId: 3, topic: 'outage' },
  ]);
});

test('subscribe is 404 for an unknown area and writes nothing', async () => {
  prisma.area.findUnique.mockResolvedValue(null);
  await expect(service.subscribe(4, { area_id: 999 }))
    .rejects.toMatchObject({ statusCode: 404, code: 'AREA_NOT_FOUND' });
  expect(prisma.areaSubscription.createMany).not.toHaveBeenCalled();
});

test('unsubscribe only deletes the rows of the logged-in user', async () => {
  prisma.areaSubscription.deleteMany.mockResolvedValue({ count: 2 });
  await service.unsubscribe(4, 3);
  expect(prisma.areaSubscription.deleteMany.mock.calls[0][0].where).toEqual({ userId: 4, areaId: 3 });
});

test('unsubscribe with a topic deletes only that topic', async () => {
  prisma.areaSubscription.deleteMany.mockResolvedValue({ count: 1 });
  await service.unsubscribe(4, 3, 'outage');
  expect(prisma.areaSubscription.deleteMany.mock.calls[0][0].where).toEqual({ userId: 4, areaId: 3, topic: 'outage' });
});

test('unsubscribe is 404 when nothing was subscribed', async () => {
  prisma.areaSubscription.deleteMany.mockResolvedValue({ count: 0 });
  await expect(service.unsubscribe(4, 3))
    .rejects.toMatchObject({ statusCode: 404, code: 'NOT_SUBSCRIBED' });
});

test('mySubscriptions includes the area names', async () => {
  prisma.areaSubscription.findMany.mockResolvedValue([
    { id: 1, areaId: 3, topic: 'outage', createdAt: new Date('2026-01-01'), area: { nameEn: 'Boyra', nameBn: 'বয়রা' } },
  ]);
  const r = await service.mySubscriptions(4);
  expect(r[0].area).toEqual({ name_en: 'Boyra', name_bn: 'বয়রা' });
  expect(prisma.areaSubscription.findMany.mock.calls[0][0].where).toEqual({ userId: 4 });
});