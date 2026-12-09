process.env.JWT_SECRET = 'test-secret';
jest.mock('../src/config/prisma', () => ({
  user: { groupBy: jest.fn(), count: jest.fn() },
  waterloggingReport: { groupBy: jest.fn(), count: jest.fn() },
  cityReport: { groupBy: jest.fn(), count: jest.fn() },
  lostFoundItem: { groupBy: jest.fn(), count: jest.fn() },
  claim: { count: jest.fn() },
  listingReport: { count: jest.fn() },
  notification: { count: jest.fn() },
  moderationLog: { findMany: jest.fn(), count: jest.fn() },
}));
const prisma = require('../src/config/prisma');
const service = require('../src/services/admin.service');

beforeEach(() => jest.resetAllMocks());

test('dashboard fills every status with 0 when empty and sums users', async () => {
  prisma.user.groupBy.mockResolvedValue([{ role: 'citizen', _count: { _all: 8 } }, { role: 'moderator', _count: { _all: 2 } }]);
  prisma.waterloggingReport.groupBy.mockResolvedValue([{ status: 'verified', _count: { _all: 3 } }]);
  prisma.cityReport.groupBy.mockResolvedValue([]);
  prisma.lostFoundItem.groupBy.mockResolvedValue([{ status: 'active', _count: { _all: 5 } }]);
  for (const m of [prisma.user.count, prisma.waterloggingReport.count, prisma.cityReport.count, prisma.lostFoundItem.count, prisma.claim.count, prisma.listingReport.count, prisma.notification.count]) m.mockResolvedValue(1);
  prisma.user.count.mockResolvedValue(9);

  const r = await service.dashboard(new Date('2026-12-09T10:00:00Z'));
  expect(r.users).toEqual({ total: 10, active: 9, by_role: { citizen: 8, moderator: 2, administrator: 0 } });
  expect(r.waterlogging.by_status).toEqual({ pending: 0, verified: 3, rejected: 0 });
  expect(r.city_reports.by_status).toEqual({ submitted: 0, under_review: 0, forwarded: 0, in_progress: 0, resolved: 0, });
  expect(r.lost_found.by_status).toEqual({ active: 5, claimed: 0, returned: 0, removed: 0 });
  expect(r.lost_found).toMatchObject({ pending_claims: 1, pending_listing_reports: 1 });
  expect(r.last_7_days).toEqual({ new_users: 9, waterlogging_reports: 1, city_reports: 1, lost_found_posts: 1 });
  expect(prisma.waterloggingReport.groupBy.mock.calls[0][0].where).toEqual({ isArchived: false, mergedIntoId: null });
  expect(prisma.user.count.mock.calls[1][0].where.createdAt.gte.toISOString()).toBe('2026-12-02T10:00:00.000Z');
});

test('listLogs filters, uses Bangladesh day bounds, and returns actor names', async () => {
  prisma.moderationLog.findMany.mockResolvedValue([
    { id: 1, actorId: 2, action: 'verify', targetType: 'waterlogging_report', targetId: 5, note: null, createdAt: new Date('2026-12-05'), actor: { id: 2, fullName: 'Mod', role: 'moderator' } },
  ]);
  prisma.moderationLog.count.mockResolvedValue(41);
  const r = await service.listLogs({ action: 'verify', actor_id: 2, from: '2026-12-01', to: '2026-12-05', page: '2', limit: '20' });
  const q = prisma.moderationLog.findMany.mock.calls[0][0];
  expect(q.where).toMatchObject({ action: 'verify', actorId: 2 });
  expect(q.where.createdAt.gte.toISOString()).toBe('2026-11-30T18:00:00.000Z');
  expect(q.where.createdAt.lte.toISOString()).toBe('2026-12-05T17:59:59.999Z');
  expect(q.skip).toBe(20);
  expect(r.pagination.total).toBe(41);
  expect(r.data[0]).toMatchObject({ action: 'verify', actor: { id: 2, full_name: 'Mod', role: 'moderator' } });
});