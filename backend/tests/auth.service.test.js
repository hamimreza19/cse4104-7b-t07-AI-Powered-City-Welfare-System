process.env.JWT_SECRET = 'test-secret';
jest.mock('../src/config/prisma', () => ({
  user: { findUnique: jest.fn(), create: jest.fn() },
}));

const bcrypt = require('bcryptjs');
const prisma = require('../src/config/prisma');
const service = require('../src/services/auth.service');
const { verifyToken } = require('../src/utils/token');

beforeEach(() => jest.clearAllMocks());

test('register stores a bcrypt hash, never the plain password, and forces citizen', async () => {
  prisma.user.findUnique.mockResolvedValue(null);
  prisma.user.create.mockResolvedValue({ id: 7 });

  await service.register({ full_name: 'Hamim', email: 'hamim@email.com', password: 'Secret@123' });

  const data = prisma.user.create.mock.calls[0][0].data;
  expect(data.passwordHash).not.toBe('Secret@123');
  expect(data.passwordHash).toMatch(/^\$2[aby]\$/);
  expect(data.role).toBe('citizen');
  expect(data.fullName).toBe('Hamim');
  expect(data.preferredLanguage).toBe('en');
});

test('register keeps the chosen language', async () => {
  prisma.user.findUnique.mockResolvedValue(null);
  prisma.user.create.mockResolvedValue({ id: 7 });
  await service.register({ full_name: 'Hamim', email: 'hamim@email.com', password: 'Secret@123', language: 'bn' });
  expect(prisma.user.create.mock.calls[0][0].data.preferredLanguage).toBe('bn');
});

test('register rejects a duplicate email with 409', async () => {
  prisma.user.findUnique.mockResolvedValue({ id: 1 });
  await expect(
    service.register({ full_name: 'Hamim', email: 'hamim@email.com', password: 'Secret@123' })
  ).rejects.toMatchObject({ statusCode: 409, code: 'EMAIL_EXISTS' });
});

test('login returns a token and the user', async () => {
  prisma.user.findUnique.mockResolvedValue({
    id: 3, fullName: 'Hamim', role: 'citizen', isActive: true,
    passwordHash: bcrypt.hashSync('Secret@123', 4),
  });
  const r = await service.login({ email: 'hamim@email.com', password: 'Secret@123' });
  expect(r.user).toEqual({ id: 3, name: 'Hamim', role: 'citizen' });
  expect(verifyToken(r.token).sub).toBe('3');
});

test('login rejects a wrong password and an unknown email the same way', async () => {
  prisma.user.findUnique.mockResolvedValueOnce({
    id: 3, fullName: 'Hamim', role: 'citizen', isActive: true,
    passwordHash: bcrypt.hashSync('Secret@123', 4),
  });
  await expect(service.login({ email: 'hamim@email.com', password: 'wrong' }))
    .rejects.toMatchObject({ statusCode: 401, code: 'INVALID_CREDENTIALS' });

  prisma.user.findUnique.mockResolvedValueOnce(null);
  await expect(service.login({ email: 'none@email.com', password: 'x' }))
    .rejects.toMatchObject({ statusCode: 401, code: 'INVALID_CREDENTIALS' });
});

test('login rejects a suspended account', async () => {
  prisma.user.findUnique.mockResolvedValue({
    id: 3, fullName: 'Hamim', role: 'citizen', isActive: false,
    passwordHash: bcrypt.hashSync('Secret@123', 4),
  });
  await expect(service.login({ email: 'hamim@email.com', password: 'Secret@123' }))
    .rejects.toMatchObject({ statusCode: 403, code: 'ACCOUNT_SUSPENDED' });
});

test('getMe exposes preferred_language as "language" and never selects secrets', async () => {
  prisma.user.findUnique.mockResolvedValue({
    id: 3, fullName: 'Hamim', email: 'hamim@email.com', role: 'citizen',
    preferredLanguage: 'bn', createdAt: new Date('2026-01-01'),
  });
  const me = await service.getMe(3);
  expect(me.language).toBe('bn');
  expect(me.full_name).toBe('Hamim');
  expect(me.preferredLanguage).toBeUndefined();
  expect(me.phone).toBeUndefined();

  const select = prisma.user.findUnique.mock.calls[0][0].select;
  expect(select.passwordHash).toBeUndefined();
  expect(select.phone).toBeUndefined();
});

test('getMe returns null for an unknown id', async () => {
  prisma.user.findUnique.mockResolvedValue(null);
  expect(await service.getMe(99)).toBeNull();
});