process.env.JWT_SECRET = 'test-secret';
jest.mock('../src/config/prisma', () => ({
  user: { findUnique: jest.fn(), create: jest.fn() },
  $queryRaw: jest.fn(),
}));

const request = require('supertest');
const bcrypt = require('bcryptjs');
const prisma = require('../src/config/prisma');
const app = require('../src/app');

const storedUser = (extra = {}) => ({
  id: 1, fullName: 'Hamim Reza', email: 'hamim@email.com', role: 'citizen',
  isActive: true, preferredLanguage: 'en', createdAt: new Date(),
  passwordHash: bcrypt.hashSync('Secret@123', 4), ...extra,
});

beforeEach(() => jest.clearAllMocks());

describe('POST /api/v1/auth/register', () => {
  test('201 creates an account', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({ id: 9 });
    const r = await request(app).post('/api/v1/auth/register')
      .send({ full_name: 'Hamim Reza', email: 'hamim@email.com', password: 'Secret@123' });
    expect(r.status).toBe(201);
    expect(r.body.data.id).toBe(9);
  });

  test('400 on a short password, in the standard error format', async () => {
    const r = await request(app).post('/api/v1/auth/register')
      .send({ full_name: 'Hamim', email: 'hamim@email.com', password: '123' });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ success: false, code: 'VALIDATION_ERROR' });
  });

  test('409 when the email is already registered', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 1 });
    const r = await request(app).post('/api/v1/auth/register')
      .send({ full_name: 'Hamim', email: 'hamim@email.com', password: 'Secret@123' });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('EMAIL_EXISTS');
  });

  test('a client cannot register itself as administrator', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({ id: 9 });
    await request(app).post('/api/v1/auth/register')
      .send({ full_name: 'Hamim', email: 'hamim@email.com', password: 'Secret@123', role: 'administrator' });
    expect(prisma.user.create.mock.calls[0][0].data.role).toBe('citizen');
  });
});

describe('login, me and logout', () => {
  test('login, then /me works with the token, and no secrets leak', async () => {
    prisma.user.findUnique.mockResolvedValue(storedUser());
    const login = await request(app).post('/api/v1/auth/login')
      .send({ email: 'hamim@email.com', password: 'Secret@123' });
    expect(login.status).toBe(200);
    expect(login.body.data.user).toEqual({ id: 1, name: 'Hamim Reza', role: 'citizen' });

    const token = login.body.data.token;
    const me = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.email).toBe('hamim@email.com');
    expect(me.body.data.language).toBe('en');
    expect(JSON.stringify(me.body)).not.toMatch(/passwordHash|password_hash|\$2[aby]\$/);

    const out = await request(app).post('/api/v1/auth/logout').set('Authorization', `Bearer ${token}`);
    expect(out.status).toBe(200);
  });

  test('401 on a wrong password', async () => {
    prisma.user.findUnique.mockResolvedValue(storedUser());
    const r = await request(app).post('/api/v1/auth/login')
      .send({ email: 'hamim@email.com', password: 'wrong-password' });
    expect(r.status).toBe(401);
    expect(r.body.code).toBe('INVALID_CREDENTIALS');
  });

  test('/me without a token is 401', async () => {
    const r = await request(app).get('/api/v1/auth/me');
    expect(r.status).toBe(401);
  });
});