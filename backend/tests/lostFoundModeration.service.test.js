process.env.JWT_SECRET = 'test-secret';

jest.mock('../src/config/prisma', () => {
  const m = {
    lostFoundItem: { findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    listingReport: { updateMany: jest.fn() },
    notification: { create: jest.fn() },
    moderationLog: { create: jest.fn() },
  };
  m.$transaction = jest.fn((fn) => fn(m));
  return m;
});

const prisma = require('../src/config/prisma');
const service = require('../src/services/lostFoundModeration.service');

beforeEach(() => {
  jest.resetAllMocks();
  prisma.$transaction.mockImplementation((fn) => fn(prisma));
});

const row = (o = {}) => ({
  id: 1, userId: 9, areaId: 2, itemType: 'found', itemName: 'Wallet', category: 'wallet_bag', description: 'Black wallet',
  photoUrl: '/u.jpg', eventDate: new Date('2026-12-01'), latitude: null, longitude: null, status: 'active',
  gdNumber: 'GD-1', createdAt: new Date('2026-12-02'), area: null, user: { id: 9, fullName: 'Rahim' },
  reports: [{ id: 4, reason: 'Spam', createdAt: new Date('2026-12-03') }], _count: { claims: 2 }, ...o,
});

describe('queue', () => {
  test('flagged=true shows only posts with pending reports, and removed posts never appear', async () => {
    prisma.lostFoundItem.findMany.mockResolvedValue([row()]);
    prisma.lostFoundItem.count.mockResolvedValue(1);
    const r = await service.queue({ flagged: true, page: '1', limit: '10' });
    expect(prisma.lostFoundItem.findMany.mock.calls[0][0].where).toEqual({ status: { not: 'removed' }, reports: { some: { status: 'pending' } } });
    expect(r.data[0]).toMatchObject({ posted_by: { id: 9, full_name: 'Rahim' }, gd_number: 'GD-1', pending_claims: 2 });
    expect(r.data[0].pending_reports[0]).toMatchObject({ id: 4, reason: 'Spam' });
  });
  test('no flag filter lists everything that is not removed', async () => {
    prisma.lostFoundItem.findMany.mockResolvedValue([]);
    prisma.lostFoundItem.count.mockResolvedValue(0);
    await service.queue({});
    expect(prisma.lostFoundItem.findMany.mock.calls[0][0].where).toEqual({ status: { not: 'removed' } });
  });
});

describe('removeItem', () => {
  test('removes the post, closes its reports, logs it and tells the owner why', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    prisma.lostFoundItem.update.mockResolvedValue(row());
    await service.removeItem(2, 1, 'Advertisement');
    expect(prisma.lostFoundItem.update.mock.calls[0][0].data).toEqual({ status: 'removed' });
    expect(prisma.listingReport.updateMany.mock.calls[0][0]).toEqual({ where: { itemId: 1, status: 'pending' }, data: { status: 'verified' } });
    expect(prisma.moderationLog.create.mock.calls[0][0].data).toMatchObject({ actorId: 2, action: 'remove_item', targetType: 'lost_found_item', targetId: 1, note: 'Advertisement' });
    expect(prisma.notification.create.mock.calls[0][0].data).toMatchObject({ userId: 9, type: 'listing_removed' });
  });
  test('404 for a missing post, 409 when it is already removed', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(null);
    await expect(service.removeItem(2, 1, 'Spam')).rejects.toMatchObject({ statusCode: 404 });
    prisma.lostFoundItem.findUnique.mockResolvedValue(row({ status: 'removed' }));
    await expect(service.removeItem(2, 1, 'Spam')).rejects.toMatchObject({ statusCode: 409 });
    expect(prisma.moderationLog.create).not.toHaveBeenCalled();
  });
});