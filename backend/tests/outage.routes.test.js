jest.mock('../src/config/prisma', () => ({
  user: { findUnique: jest.fn() },
  authority: { findUnique: jest.fn() },
  area: { findUnique: jest.fn(), findMany: jest.fn() },
  areaSubscription: { findMany: jest.fn() },
  notification: { createMany: jest.fn() },
  moderationLog: { create: jest.fn() },
  outageNotice: {
    findUnique: jest.fn(), findMany: jest.fn(), count: jest.fn(),
    create: jest.fn(), updateMany: jest.fn(),
  },
  outageObservation: { findMany: jest.fn(), count: jest.fn(), create: jest.fn() },
  $transaction: jest.fn(),
}));

const request = require('supertest');
const prisma = require('../src/config/prisma');
const { signToken } = require('../src/utils/token');
const app = require('../src/app');

const as = (role) => {
  prisma.user.findUnique.mockResolvedValue({ id: 4, fullName: 'X', email: 'x@e.com', role, isActive: true });
  return { Authorization: `Bearer ${signToken({ id: 4, role })}` };
};

const notice = (over = {}) => ({
  id: 5, authorityId: 1, areaId: 2, createdById: 1, startTime: new Date('2026-12-06T16:00:00Z'),
  durationMinutes: 120, reason: null, source: 'WZPDCL notice 41', isCancelled: false,
  publishedAt: null, restoredAt: null, createdAt: new Date(),
  authority: { name: 'WZPDCL', type: 'electricity' }, area: { nameEn: 'Boyra', nameBn: 'বয়রা' }, ...over,
});

const body = {
  authority_id: 1, area_id: 2, start_time: '2026-12-06T22:00:00+06:00',
  duration_minutes: 120, source: 'WZPDCL notice 41',
};

beforeEach(() => {
  jest.resetAllMocks();
  prisma.$transaction.mockImplementation((arg) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg)));
  prisma.moderationLog.create.mockResolvedValue({});
});

describe('public routes', () => {
  test('GET /outages works without a token', async () => {
    prisma.outageNotice.findMany.mockResolvedValue([notice({ publishedAt: new Date() })]);
    prisma.outageNotice.count.mockResolvedValue(1);
    const r = await request(app).get('/api/v1/outages?area_id=2&date=2026-12-06');
    expect(r.status).toBe(200);
    expect(r.body.data[0]).toMatchObject({ kind: 'official', status: 'published', area_id: 2 });
    expect(r.body.pagination.total).toBe(1);
  });

  test('GET /outages 400 for a bad date', async () => {
    expect((await request(app).get('/api/v1/outages?date=2026-02-30')).status).toBe(400);
  });

  test('GET /outages/observations is public and is not mistaken for an id', async () => {
    prisma.outageObservation.findMany.mockResolvedValue([]);
    prisma.outageObservation.count.mockResolvedValue(0);
    const r = await request(app).get('/api/v1/outages/observations');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ success: true, clusters: [] });
  });

  test('GET /outages/:id: 404 for a draft, 200 once published', async () => {
    prisma.outageNotice.findUnique.mockResolvedValueOnce(notice());
    expect((await request(app).get('/api/v1/outages/5')).status).toBe(404);
    prisma.outageNotice.findUnique.mockResolvedValueOnce(notice({ publishedAt: new Date() }));
    expect((await request(app).get('/api/v1/outages/5')).status).toBe(200);
  });
});

describe('admin routes need an administrator', () => {
  test.each([
    ['post', '/api/v1/outages'],
    ['put', '/api/v1/outages/5'],
    ['patch', '/api/v1/outages/5/publish'],
    ['patch', '/api/v1/outages/5/cancel'],
    ['patch', '/api/v1/outages/5/restore'],
    ['post', '/api/v1/outages/extract'],
    ['get', '/api/v1/outages/patterns'],
    ['get', '/api/v1/outages/manage'],
  ])('%s %s: 401 without a token, 403 for a moderator', async (method, url) => {
    expect((await request(app)[method](url).send(body)).status).toBe(401);
    expect((await request(app)[method](url).set(as('moderator')).send(body)).status).toBe(403);
  });
});

describe('admin actions', () => {
  test('POST /outages creates a draft (201)', async () => {
    const headers = as('administrator');
    prisma.authority.findUnique.mockResolvedValue({ id: 1, type: 'electricity' });
    prisma.area.findUnique.mockResolvedValue({ id: 2 });
    prisma.outageNotice.create.mockResolvedValue({ id: 5 });
    prisma.outageNotice.findUnique.mockResolvedValue(notice());
    const r = await request(app).post('/api/v1/outages').set(headers).send(body);
    expect(r.status).toBe(201);
    expect(r.body.data.status).toBe('draft');
  });

  test('POST /outages 400 for a bad body', async () => {
    const r = await request(app).post('/api/v1/outages').set(as('administrator')).send({ ...body, duration_minutes: 0 });
    expect(r.status).toBe(400);
  });

  test('PATCH publish returns the alert count', async () => {
    const headers = as('administrator');
    prisma.outageNotice.findUnique.mockResolvedValue(notice({ publishedAt: new Date() }));
    prisma.outageNotice.updateMany.mockResolvedValue({ count: 1 });
    prisma.areaSubscription.findMany.mockResolvedValue([{ userId: 7 }]);
    const r = await request(app).patch('/api/v1/outages/5/publish').set(headers);
    expect(r.status).toBe(200);
    expect(r.body.data.alerts_sent).toBe(1);
  });

  test('PATCH publish 409 when it was already published', async () => {
    const headers = as('administrator');
    prisma.outageNotice.findUnique.mockResolvedValue(notice({ publishedAt: new Date() }));
    prisma.outageNotice.updateMany.mockResolvedValue({ count: 0 });
    expect((await request(app).patch('/api/v1/outages/5/publish').set(headers)).status).toBe(409);
  });

  test('PATCH cancel needs a reason', async () => {
    const r = await request(app).patch('/api/v1/outages/5/cancel').set(as('administrator')).send({});
    expect(r.status).toBe(400);
  });

  test('POST extract: 503 when the AI service is off', async () => {
    const r = await request(app).post('/api/v1/outages/extract').set(as('administrator'))
      .send({ notice_text: 'Planned power cut in Boyra tomorrow night for repairs' });
    expect(r.status).toBe(503);
    expect(r.body.code).toBe('AI_UNAVAILABLE');
  });
});

describe('POST /outages/observations', () => {
  test('401 without a token, 403 for an administrator', async () => {
    expect((await request(app).post('/api/v1/outages/observations').send({ area_id: 2 })).status).toBe(401);
    expect((await request(app).post('/api/v1/outages/observations').set(as('administrator')).send({ area_id: 2 })).status).toBe(403);
  });

  test('201 for a citizen, shown as unconfirmed', async () => {
    const headers = as('citizen');
    prisma.area.findUnique.mockResolvedValue({ id: 2 });
    prisma.outageObservation.create.mockResolvedValue({
      id: 1, areaId: 2, latitude: null, longitude: null, description: null,
      observedAt: new Date(), area: { nameEn: 'Boyra', nameBn: 'বয়রা' },
    });
    const r = await request(app).post('/api/v1/outages/observations').set(headers).send({ area_id: 2 });
    expect(r.status).toBe(201);
    expect(r.body.data.verification).toBe('unconfirmed');
  });

  test('400 when only lat is sent', async () => {
    const r = await request(app).post('/api/v1/outages/observations').set(as('citizen')).send({ area_id: 2, lat: 22.8 });
    expect(r.status).toBe(400);
  });
});