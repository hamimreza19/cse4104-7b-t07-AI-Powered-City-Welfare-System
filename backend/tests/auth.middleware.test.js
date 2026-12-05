process.env.JWT_SECRET = 'test-secret';
jest.mock('../src/config/prisma', () => ({ user: { findUnique: jest.fn() } }));

const express = require('express');
const request = require('supertest');
const prisma = require('../src/config/prisma');
const { signToken } = require('../src/utils/token');
const { authenticate, moderatorUp, adminOnly } = require('../src/middleware/auth');
const errorHandler = require('../src/middleware/errorHandler');

const app = express();
app.get('/me', authenticate, (req, res) => res.json({ user: req.user }));
app.get('/mod', authenticate, moderatorUp, (req, res) => res.json({ ok: true }));
app.get('/admin', authenticate, adminOnly, (req, res) => res.json({ ok: true }));
app.use(errorHandler);

const bearer = (user) => `Bearer ${signToken(user)}`;
const dbUser = (role, isActive = true) => ({ id: 1, fullName: 'T', email: 't@t.com', role, isActive });

test('401 when there is no token', async () => {
  const r = await request(app).get('/me');
  expect(r.status).toBe(401);
  expect(r.body.code).toBe('UNAUTHORIZED');
});

test('401 for a garbage token', async () => {
  const r = await request(app).get('/me').set('Authorization', 'Bearer nonsense');
  expect(r.status).toBe(401);
});

test('200 with a valid token', async () => {
  prisma.user.findUnique.mockResolvedValue(dbUser('citizen'));
  const r = await request(app).get('/me').set('Authorization', bearer({ id: 1, role: 'citizen' }));
  expect(r.status).toBe(200);
  expect(r.body.user.role).toBe('citizen');
});

test('403 when a citizen opens a moderator route', async () => {
  prisma.user.findUnique.mockResolvedValue(dbUser('citizen'));
  const r = await request(app).get('/mod').set('Authorization', bearer({ id: 1, role: 'citizen' }));
  expect(r.status).toBe(403);
  expect(r.body.code).toBe('FORBIDDEN');
});

test('moderator may open a moderator route but not an admin route', async () => {
  prisma.user.findUnique.mockResolvedValue(dbUser('moderator'));
  const h = { Authorization: bearer({ id: 1, role: 'moderator' }) };
  expect((await request(app).get('/mod').set(h)).status).toBe(200);
  expect((await request(app).get('/admin').set(h)).status).toBe(403);
});

test('administrator may open moderator and admin routes', async () => {
  prisma.user.findUnique.mockResolvedValue(dbUser('administrator'));
  const h = { Authorization: bearer({ id: 1, role: 'administrator' }) };
  expect((await request(app).get('/mod').set(h)).status).toBe(200);
  expect((await request(app).get('/admin').set(h)).status).toBe(200);
});

test('the role comes from the database, not from the token', async () => {
  // token claims administrator, but the database says citizen
  prisma.user.findUnique.mockResolvedValue(dbUser('citizen'));
  const r = await request(app).get('/admin').set('Authorization', bearer({ id: 1, role: 'administrator' }));
  expect(r.status).toBe(403);
});

test('403 for a suspended account', async () => {
  prisma.user.findUnique.mockResolvedValue(dbUser('citizen', false));
  const r = await request(app).get('/me').set('Authorization', bearer({ id: 1, role: 'citizen' }));
  expect(r.status).toBe(403);
  expect(r.body.code).toBe('ACCOUNT_SUSPENDED');
});