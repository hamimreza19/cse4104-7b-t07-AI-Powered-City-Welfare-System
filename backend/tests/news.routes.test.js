jest.mock('../src/config/prisma', () => ({
  user: { findUnique: jest.fn() },
  waterloggingNews: { findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
  moderationLog: { create: jest.fn() },
  area: { findUnique: jest.fn() },
  $transaction: jest.fn(),
}));
jest.mock('../src/services/news.service', () => ({
  listNews: jest.fn(), updateNews: jest.fn(), collectNews: jest.fn(), archiveOldNews: jest.fn(),
}));

const request = require('supertest');
const prisma = require('../src/config/prisma');
const service = require('../src/services/news.service');
const { signToken } = require('../src/utils/token');
const app = require('../src/app');

const as = (role) => {
  prisma.user.findUnique.mockResolvedValue({ id: 4, fullName: 'X', email: 'x@e.com', role, isActive: true });
  return { Authorization: `Bearer ${signToken({ id: 4, role })}` };
};

beforeEach(() => jest.resetAllMocks());

test('GET /news: 401 without token, 403 for citizen, 200 for moderator', async () => {
  expect((await request(app).get('/api/v1/news')).status).toBe(401);
  expect((await request(app).get('/api/v1/news').set(as('citizen'))).status).toBe(403);
  service.listNews.mockResolvedValue({ items: [], total: 0 });
  expect((await request(app).get('/api/v1/news').set(as('moderator'))).status).toBe(200);
});

test('POST /news/collect: 403 for moderator, 200 for admin', async () => {
  expect((await request(app).post('/api/v1/news/collect').set(as('moderator'))).status).toBe(403);
  service.collectNews.mockResolvedValue({ feeds: 1, feeds_failed: 0, fetched: 4, created: 2, skipped: 2 });
  service.archiveOldNews.mockResolvedValue(1);
  const r = await request(app).post('/api/v1/news/collect').set(as('administrator'));
  expect(r.status).toBe(200);
  expect(r.body.data).toMatchObject({ new_articles: 2, archived: 1 });
});

test('PATCH /news/:id: moderator forbidden, empty body 400, admin 200', async () => {
  expect((await request(app).patch('/api/v1/news/1').set(as('moderator')).send({ status: 'verified' })).status).toBe(403);
  expect((await request(app).patch('/api/v1/news/1').set(as('administrator')).send({})).status).toBe(400);
  service.updateNews.mockResolvedValue({ item: { id: 1 }, log: { id: 1 } });
  expect((await request(app).patch('/api/v1/news/1').set(as('administrator')).send({ status: 'verified' })).status).toBe(200);
});