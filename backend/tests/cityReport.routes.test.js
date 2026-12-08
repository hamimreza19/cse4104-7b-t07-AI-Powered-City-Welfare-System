process.env.JWT_SECRET = 'test-secret';

jest.mock('../src/config/prisma', () => {
  const m = {
    user: { findUnique: jest.fn() },
    area: { findMany: jest.fn(), findUnique: jest.fn() },
    authority: { findUnique: jest.fn() },
    notification: { create: jest.fn() },
    moderationLog: { create: jest.fn() },
    cityReportUpdate: { create: jest.fn() },
    cityReport: {
      create: jest.fn(), findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn(), update: jest.fn(), groupBy: jest.fn(),
    },
    $queryRaw: jest.fn(),
  };
  m.$transaction = jest.fn((fn) => fn(m));
  return m;
});

const request = require('supertest');
const prisma = require('../src/config/prisma');
const { signToken } = require('../src/utils/token');
const app = require('../src/app');

const as = (role = 'citizen', id = 4) => {
  prisma.user.findUnique.mockResolvedValue({ id, fullName: 'Rahim', email: 'r@e.com', role, isActive: true });
  return { Authorization: `Bearer ${signToken({ id, role })}` };
};
const row = (o = {}) => ({
  id: 1, userId: 4, areaId: 2, category: 'other', description: 'Garbage pile', photoUrl: '/uploads/0.jpg',
  latitude: '22.81', longitude: '89.55', status: 'submitted', isSpam: false, createdAt: new Date('2026-12-05'),
  area: null, forwardedTo: null, user: { id: 4, fullName: 'Rahim' }, updates: [], ...o,
});
const text = (req) =>
  req.field('description', 'Garbage pile near the school gate').field('lat', '22.81').field('lng', '89.55');

beforeEach(() => {
  jest.resetAllMocks();
  delete process.env.GEMINI_API_KEY;
  prisma.$transaction.mockImplementation((fn) => fn(prisma));
});

describe('POST /api/v1/city-reports', () => {
  test('401 without a token, 403 for a moderator', async () => {
    expect((await request(app).post('/api/v1/city-reports')).status).toBe(401);
    expect((await text(request(app).post('/api/v1/city-reports').set(as('moderator')).attach('photo', Buffer.from('x'), 'a.jpg'))).status).toBe(403);
  });
  test('400 without a photo', async () => {
    const r = await text(request(app).post('/api/v1/city-reports').set(as()).type('form'));
    expect(r.status).toBe(400);
  });
  test('400 for a missing location', async () => {
    const r = await request(app).post('/api/v1/city-reports').set(as())
      .field('description', 'Garbage pile near the gate').attach('photo', Buffer.from('x'), 'a.jpg');
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('VALIDATION_ERROR');
  });
  test('201 with a photo, status submitted, works with no Gemini key', async () => {
    prisma.area.findMany.mockResolvedValue([]);
    prisma.cityReport.create.mockResolvedValue(row());
    const r = await text(request(app).post('/api/v1/city-reports').set(as()).attach('photo', Buffer.from('x'), 'a.jpg'));
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ status: 'submitted', status_label: 'Submitted' });
  });
});

describe('GET /api/v1/city-reports', () => {
  test('401 without a token; citizen list is limited to own reports', async () => {
    expect((await request(app).get('/api/v1/city-reports')).status).toBe(401);
    prisma.cityReport.findMany.mockResolvedValue([row()]);
    prisma.cityReport.count.mockResolvedValue(1);
    const r = await request(app).get('/api/v1/city-reports?status=submitted').set(as('citizen', 4));
    expect(r.status).toBe(200);
    expect(prisma.cityReport.findMany.mock.calls[0][0].where.userId).toBe(4);
    expect(r.body.pagination.total).toBe(1);
  });
  test('400 for a bad filter', async () => {
    expect((await request(app).get('/api/v1/city-reports?category=noise').set(as())).status).toBe(400);
  });
});

describe('summary, detail', () => {
  test('summary: 403 for a citizen, 200 for a moderator (and not mistaken for an id)', async () => {
    expect((await request(app).get('/api/v1/city-reports/summary').set(as('citizen'))).status).toBe(403);
    prisma.cityReport.groupBy.mockResolvedValue([]);
    const r = await request(app).get('/api/v1/city-reports/summary').set(as('moderator', 2));
    expect(r.status).toBe(200);
    expect(r.body.data).toEqual({ totals: { by_status: {}, by_category: {} }, areas: [] });
  });
  test('detail: owner 200, other citizen 404, bad id 400', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row());
    expect((await request(app).get('/api/v1/city-reports/1').set(as('citizen', 4))).status).toBe(200);
    expect((await request(app).get('/api/v1/city-reports/1').set(as('citizen', 5))).status).toBe(404);
    expect((await request(app).get('/api/v1/city-reports/abc').set(as())).status).toBe(400);
  });
});

describe('moderator actions', () => {
  test('status: 403 for citizen, 400 without a note for in_progress, 200 for under_review', async () => {
    expect((await request(app).patch('/api/v1/city-reports/1/status').set(as('citizen')).send({ status: 'under_review' })).status).toBe(403);
    expect((await request(app).patch('/api/v1/city-reports/1/status').set(as('moderator', 2)).send({ status: 'in_progress' })).status).toBe(400);
    prisma.cityReport.findUnique.mockResolvedValue(row());
    prisma.cityReport.update.mockResolvedValue(row({ status: 'under_review' }));
    const r = await request(app).patch('/api/v1/city-reports/1/status').set(as('moderator', 2)).send({ status: 'under_review' });
    expect(r.status).toBe(200);
    expect(r.body.data.status).toBe('under_review');
    expect(r.body.data.ai_suggestion.label).toBe('Suggested by AI');
  });
  test('status: resolved with a proof photo in form-data', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row({ status: 'in_progress' }));
    prisma.cityReport.update.mockResolvedValue(row({ status: 'resolved' }));
    const r = await request(app).patch('/api/v1/city-reports/1/status').set(as('moderator', 2))
      .field('status', 'resolved').field('note', 'Road repaired')
      .attach('proof_photo', Buffer.from('x'), 'proof.jpg');
    expect(r.status).toBe(200);
    expect(prisma.cityReportUpdate.create.mock.calls[0][0].data.proofPhotoUrl).toBe('/uploads/0.jpg');
  });
  test('status: skipping a step gives 409', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row());
    const r = await request(app).patch('/api/v1/city-reports/1/status').set(as('moderator', 2))
      .field('status', 'resolved').field('note', 'Already fixed').attach('proof_photo', Buffer.from('x'), 'p.jpg');
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('INVALID_STATUS_FLOW');
  });
  test('forward: needs authority_id; 200 when under_review', async () => {
    expect((await request(app).post('/api/v1/city-reports/1/forward').set(as('moderator', 2)).send({})).status).toBe(400);
    prisma.cityReport.findUnique.mockResolvedValue(row({ status: 'under_review' }));
    prisma.authority.findUnique.mockResolvedValue({ id: 2, name: 'Khulna City Corporation' });
    prisma.cityReport.update.mockResolvedValue(row({ status: 'forwarded', forwardedTo: { id: 2, name: 'Khulna City Corporation' } }));
    const r = await request(app).post('/api/v1/city-reports/1/forward').set(as('administrator', 1)).send({ authority_id: 2 });
    expect(r.status).toBe(200);
    expect(r.body.data.forwarded_to.name).toBe('Khulna City Corporation');
  });
  test('analyze: 503 with a clear message when Gemini is not configured', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row());
    const r = await request(app).post('/api/v1/city-reports/1/analyze').set(as('moderator', 2));
    expect(r.status).toBe(503);
    expect(r.body.code).toBe('AI_UNAVAILABLE');
  });
  test('delete: 403 / 200 and the reason is logged', async () => {
    expect((await request(app).delete('/api/v1/city-reports/1').set(as('citizen'))).status).toBe(403);
    prisma.cityReport.findUnique.mockResolvedValue(row());
    prisma.cityReport.update.mockResolvedValue(row());
    const r = await request(app).delete('/api/v1/city-reports/1?reason=advertisement').set(as('moderator', 2));
    expect(r.status).toBe(200);
    expect(prisma.moderationLog.create.mock.calls[0][0].data.note).toBe('advertisement');
  });
});