process.env.JWT_SECRET = 'test-secret';
jest.mock('../src/config/prisma', () => ({
  user: { findUnique: jest.fn(), groupBy: jest.fn(), count: jest.fn() },
  notification: { findMany: jest.fn(), count: jest.fn(), updateMany: jest.fn(), findUnique: jest.fn(), deleteMany: jest.fn() },
  waterloggingReport: { findMany: jest.fn(), groupBy: jest.fn(), count: jest.fn() },
  cityReport: { findMany: jest.fn(), groupBy: jest.fn(), count: jest.fn() },
  lostFoundItem: { findMany: jest.fn(), groupBy: jest.fn(), count: jest.fn() },
  claim: { count: jest.fn() },
  listingReport: { count: jest.fn() },
  moderationLog: { findMany: jest.fn(), count: jest.fn() },
  $queryRaw: jest.fn(),
}));
const request = require('supertest');
const prisma = require('../src/config/prisma');
const { signToken } = require('../src/utils/token');
const app = require('../src/app');

const as = (role = 'citizen', id = 4) => {
  prisma.user.findUnique.mockResolvedValue({ id, fullName: 'X', email: 'x@e.com', role, isActive: true });
  return { Authorization: `Bearer ${signToken({ id, role })}` };
};
beforeEach(() => jest.resetAllMocks());

describe('/notifications', () => {
  test('401 without a token', async () => {
    expect((await request(app).get('/api/v1/notifications')).status).toBe(401);
  });
  test('list, unread-count and read-all are routed before /:id', async () => {
    prisma.notification.findMany.mockResolvedValue([]);
    prisma.notification.count.mockResolvedValue(0);
    const h = as();
    expect((await request(app).get('/api/v1/notifications?is_read=false').set(h)).status).toBe(200);
    expect((await request(app).get('/api/v1/notifications/unread-count').set(h)).body.data).toEqual({ unread_count: 0 });
    prisma.notification.updateMany.mockResolvedValue({ count: 2 });
    const r = await request(app).patch('/api/v1/notifications/read-all').set(h);
    expect(r.body.data).toEqual({ updated: 2 });
  });
  test('mark one read: 200 for the owner, 404 for another user, 400 for a bad id', async () => {
    prisma.notification.updateMany.mockResolvedValue({ count: 1 });
    prisma.notification.findUnique.mockResolvedValue({ id: 1, type: 'match', title: 'T', message: 'M', isRead: true, createdAt: new Date() });
    expect((await request(app).patch('/api/v1/notifications/1/read').set(as())).status).toBe(200);
    prisma.notification.updateMany.mockResolvedValue({ count: 0 });
    expect((await request(app).patch('/api/v1/notifications/1/read').set(as())).status).toBe(404);
    expect((await request(app).patch('/api/v1/notifications/abc/read').set(as())).status).toBe(400);
  });
});

describe('/map', () => {
  test('public, and validates the query', async () => {
    prisma.waterloggingReport.findMany.mockResolvedValue([]);
    prisma.cityReport.findMany.mockResolvedValue([]);
    prisma.lostFoundItem.findMany.mockResolvedValue([]);
    const r = await request(app).get('/api/v1/map?layers=waterlogging,lost_found');
    expect(r.status).toBe(200);
    expect(r.body.data.counts).toEqual({ waterlogging: 0, lost_found: 0 });
    expect((await request(app).get('/api/v1/map?layers=weather')).status).toBe(400);
  });
});

describe('/admin', () => {
  test('401 without a token, 403 for citizen and moderator', async () => {
    expect((await request(app).get('/api/v1/admin/dashboard')).status).toBe(401);
    expect((await request(app).get('/api/v1/admin/dashboard').set(as('citizen'))).status).toBe(403);
    expect((await request(app).get('/api/v1/admin/logs').set(as('moderator'))).status).toBe(403);
  });
  test('administrator gets the dashboard and logs', async () => {
    prisma.user.groupBy.mockResolvedValue([]);
    prisma.waterloggingReport.groupBy.mockResolvedValue([]);
    prisma.cityReport.groupBy.mockResolvedValue([]);
    prisma.lostFoundItem.groupBy.mockResolvedValue([]);
    for (const m of [prisma.user.count, prisma.waterloggingReport.count, prisma.cityReport.count, prisma.lostFoundItem.count, prisma.claim.count, prisma.listingReport.count, prisma.notification.count]) m.mockResolvedValue(0);
    prisma.moderationLog.findMany.mockResolvedValue([]);
    prisma.moderationLog.count.mockResolvedValue(0);
    const h = as('administrator', 1);
    const d = await request(app).get('/api/v1/admin/dashboard').set(h);
    expect(d.status).toBe(200);
    expect(d.body.data.users.by_role).toEqual({ citizen: 0, moderator: 0, administrator: 0 });
    expect((await request(app).get('/api/v1/admin/logs?action=verify').set(h)).status).toBe(200);
    expect((await request(app).get('/api/v1/admin/logs?from=2026-02-30').set(h)).status).toBe(400);
  });
});