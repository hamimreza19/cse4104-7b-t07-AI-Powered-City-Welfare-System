process.env.JWT_SECRET = 'test-secret';

jest.mock('../src/config/prisma', () => ({
  user: { findUnique: jest.fn() },
  area: { findMany: jest.fn(), findUnique: jest.fn() },
  areaSubscription: { createMany: jest.fn(), findMany: jest.fn(), deleteMany: jest.fn() },
  $queryRaw: jest.fn(),
}));

const request = require('supertest');
const prisma = require('../src/config/prisma');
const { signToken } = require('../src/utils/token');
const app = require('../src/app');

const as = (role = 'citizen') => {
  prisma.user.findUnique.mockResolvedValue({
    id: 4, fullName: 'Hamim Reza', email: 'hamim@email.com', role, isActive: true,
  });
  return { Authorization: `Bearer ${signToken({ id: 4, role })}` };
};

beforeEach(() => jest.resetAllMocks());

describe('GET /api/v1/areas (public)', () => {
  test('200 without a token', async () => {
    prisma.area.findMany.mockResolvedValue([
      { id: 1, nameEn: 'Boyra', nameBn: 'বয়রা', latitude: '22.826000', longitude: '89.549000' },
    ]);
    const r = await request(app).get('/api/v1/areas');
    expect(r.status).toBe(200);
    expect(r.body.data[0]).toMatchObject({ id: 1, name_en: 'Boyra', name_bn: 'বয়রা', latitude: 22.826 });
  });
});

describe('POST /api/v1/areas/subscribe', () => {
  test('401 without a token', async () => {
    const r = await request(app).post('/api/v1/areas/subscribe').send({ area_id: 1 });
    expect(r.status).toBe(401);
  });

  test('403 for a moderator (citizen-only endpoint)', async () => {
    const r = await request(app).post('/api/v1/areas/subscribe').set(as('moderator')).send({ area_id: 1 });
    expect(r.status).toBe(403);
  });

  test('400 for a missing or invalid area_id, and for an unknown topic', async () => {
    const h = as();
    expect((await request(app).post('/api/v1/areas/subscribe').set(h).send({})).status).toBe(400);
    expect((await request(app).post('/api/v1/areas/subscribe').set(h).send({ area_id: 'abc' })).status).toBe(400);
    expect((await request(app).post('/api/v1/areas/subscribe').set(h).send({ area_id: 1, topic: 'flood' })).status).toBe(400);
  });

  test('404 for an area that does not exist', async () => {
    const h = as();
    prisma.area.findUnique.mockResolvedValue(null);
    const r = await request(app).post('/api/v1/areas/subscribe').set(h).send({ area_id: 999 });
    expect(r.status).toBe(404);
    expect(r.body.code).toBe('AREA_NOT_FOUND');
  });

  test('201 returns the subscription records', async () => {
    const h = as();
    prisma.area.findUnique.mockResolvedValue({ id: 1 });
    prisma.areaSubscription.createMany.mockResolvedValue({ count: 2 });
    prisma.areaSubscription.findMany.mockResolvedValue([
      { id: 7, areaId: 1, topic: 'outage', createdAt: new Date('2026-01-01') },
      { id: 8, areaId: 1, topic: 'waterlogging', createdAt: new Date('2026-01-01') },
    ]);
    const r = await request(app).post('/api/v1/areas/subscribe').set(h).send({ area_id: 1 });
    expect(r.status).toBe(201);
    expect(r.body.data).toHaveLength(2);
    expect(r.body.data[0]).toMatchObject({ id: 7, area_id: 1, topic: 'outage' });
  });
});

describe('DELETE /api/v1/areas/subscribe/:areaId', () => {
  test('200 when the subscription is removed', async () => {
    const h = as();
    prisma.areaSubscription.deleteMany.mockResolvedValue({ count: 2 });
    const r = await request(app).delete('/api/v1/areas/subscribe/3').set(h);
    expect(r.status).toBe(200);
    expect(prisma.areaSubscription.deleteMany.mock.calls[0][0].where).toEqual({ userId: 4, areaId: 3 });
  });

  test('topic in the query removes only that topic', async () => {
    const h = as();
    prisma.areaSubscription.deleteMany.mockResolvedValue({ count: 1 });
    await request(app).delete('/api/v1/areas/subscribe/3?topic=outage').set(h);
    expect(prisma.areaSubscription.deleteMany.mock.calls[0][0].where).toEqual({ userId: 4, areaId: 3, topic: 'outage' });
  });

  test('404 when there was nothing to remove', async () => {
    const h = as();
    prisma.areaSubscription.deleteMany.mockResolvedValue({ count: 0 });
    const r = await request(app).delete('/api/v1/areas/subscribe/3').set(h);
    expect(r.status).toBe(404);
    expect(r.body.code).toBe('NOT_SUBSCRIBED');
  });

  test('400 for a non-numeric area id', async () => {
    const r = await request(app).delete('/api/v1/areas/subscribe/abc').set(as());
    expect(r.status).toBe(400);
  });
});

describe('GET /api/v1/areas/subscriptions', () => {
  test('200 lists my subscriptions with area names', async () => {
    const h = as();
    prisma.areaSubscription.findMany.mockResolvedValue([
      { id: 7, areaId: 1, topic: 'outage', createdAt: new Date('2026-01-01'), area: { nameEn: 'Boyra', nameBn: 'বয়রা' } },
    ]);
    const r = await request(app).get('/api/v1/areas/subscriptions').set(h);
    expect(r.status).toBe(200);
    expect(r.body.data[0].area.name_en).toBe('Boyra');
  });

  test('401 without a token', async () => {
    const r = await request(app).get('/api/v1/areas/subscriptions');
    expect(r.status).toBe(401);
  });
});