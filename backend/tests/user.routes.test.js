process.env.JWT_SECRET = 'test-secret';

jest.mock('../src/config/prisma', () => ({
  user: { findUnique: jest.fn(), update: jest.fn() },
  waterloggingReport: { findMany: jest.fn(), count: jest.fn() },
  outageObservation: { findMany: jest.fn(), count: jest.fn() },
  cityReport: { findMany: jest.fn(), count: jest.fn() },
  lostFoundItem: { findMany: jest.fn(), count: jest.fn() },
  $queryRaw: jest.fn(),
}));

const request = require('supertest');
const prisma = require('../src/config/prisma');
const { signToken } = require('../src/utils/token');
const app = require('../src/app');

const account = (role = 'citizen') => ({
  id: 4, fullName: 'Hamim Reza', email: 'hamim@email.com', phone: '01711111111', role,
  isActive: true, preferredLanguage: 'en', createdAt: new Date('2026-01-01'),
  passwordHash: '$2b$04$secrethashsecrethashsecrethashsecrethashsecrethashsecr',
});
const as = (role = 'citizen') => {
  prisma.user.findUnique.mockResolvedValue(account(role));
  return { Authorization: `Bearer ${signToken({ id: 4, role })}` };
};

beforeEach(() => {
  jest.resetAllMocks();
  for (const m of ['waterloggingReport', 'outageObservation', 'cityReport', 'lostFoundItem']) {
    prisma[m].findMany.mockResolvedValue([]);
    prisma[m].count.mockResolvedValue(0);
  }
});

describe('GET /api/v1/users/profile', () => {
  test('401 without a token', async () => {
    const r = await request(app).get('/api/v1/users/profile');
    expect(r.status).toBe(401);
  });

  test('200 with the own profile, and no password hash', async () => {
    const r = await request(app).get('/api/v1/users/profile').set(as());
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ id: 4, full_name: 'Hamim Reza', phone: '01711111111', language: 'en' });
    expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|password_hash|\$2[aby]\$/);
  });
});

describe('PUT /api/v1/users/profile', () => {
  test('400 when nothing is sent', async () => {
    const r = await request(app).put('/api/v1/users/profile').set(as()).send({});
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ success: false, code: 'VALIDATION_ERROR' });
  });

  test('400 for an unknown language or a bad phone number', async () => {
    const h = as();
    expect((await request(app).put('/api/v1/users/profile').set(h).send({ language: 'fr' })).status).toBe(400);
    expect((await request(app).put('/api/v1/users/profile').set(h).send({ phone: 'abc' })).status).toBe(400);
  });

  test('200 updates the profile', async () => {
    const h = as();
    prisma.user.update.mockResolvedValue({ ...account(), fullName: 'Hamim Reza', preferredLanguage: 'bn' });
    const r = await request(app).put('/api/v1/users/profile').set(h).send({ full_name: 'Hamim Reza', language: 'BN' });
    expect(r.status).toBe(200);
    expect(r.body.data.full_name).toBe('Hamim Reza');
    expect(prisma.user.update.mock.calls[0][0].data).toEqual({ fullName: 'Hamim Reza', preferredLanguage: 'bn' });
  });

  test('a role sent in the body is ignored (no self-promotion)', async () => {
    const h = as();
    prisma.user.update.mockResolvedValue(account());
    await request(app).put('/api/v1/users/profile').set(h)
      .send({ full_name: 'Hamim Reza', role: 'administrator', is_active: true });
    const data = prisma.user.update.mock.calls[0][0].data;
    expect(data.role).toBeUndefined();
    expect(data.isActive).toBeUndefined();
  });
});

describe('GET /api/v1/users/my-submissions', () => {
  test('200 with the paginated shape for a citizen', async () => {
    const r = await request(app).get('/api/v1/users/my-submissions?page=1').set(as());
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      success: true, data: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 },
    });
  });

  test('403 for a moderator (citizen-only endpoint)', async () => {
    const r = await request(app).get('/api/v1/users/my-submissions').set(as('moderator'));
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('FORBIDDEN');
  });

  test('400 for an unknown type or status', async () => {
    const h = as();
    expect((await request(app).get('/api/v1/users/my-submissions?type=banana').set(h)).status).toBe(400);
    expect((await request(app).get('/api/v1/users/my-submissions?status=banana').set(h)).status).toBe(400);
  });

  test('400 when the status does not match the type', async () => {
    const r = await request(app).get('/api/v1/users/my-submissions?type=item&status=pending').set(as());
    expect(r.status).toBe(400);
  });
});