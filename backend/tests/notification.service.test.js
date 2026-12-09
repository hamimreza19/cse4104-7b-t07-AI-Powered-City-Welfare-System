process.env.JWT_SECRET = 'test-secret';
jest.mock('../src/config/prisma', () => ({
  notification: { findMany: jest.fn(), count: jest.fn(), updateMany: jest.fn(), findUnique: jest.fn(), deleteMany: jest.fn() },
}));
const prisma = require('../src/config/prisma');
const service = require('../src/services/notification.service');

beforeEach(() => jest.resetAllMocks());

const row = (o = {}) => ({ id: 1, userId: 4, type: 'match', title: 'T', message: 'M', relatedType: 'lost_found_item', relatedId: 7, isRead: false, emailSent: true, createdAt: new Date('2026-12-05'), ...o });

test('list: only the caller\'s notifications, filtered, paginated, with the unread count and no internal fields', async () => {
  prisma.notification.findMany.mockResolvedValue([row()]);
  prisma.notification.count.mockResolvedValueOnce(12).mockResolvedValueOnce(5);
  const r = await service.list(4, { is_read: false, type: 'match', page: '2', limit: '5' });
  const q = prisma.notification.findMany.mock.calls[0][0];
  expect(q.where).toEqual({ userId: 4, isRead: false, type: 'match' });
  expect(q.skip).toBe(5);
  expect(r.pagination).toEqual({ page: 2, limit: 5, total: 12, totalPages: 3 });
  expect(r.unread_count).toBe(5);
  expect(r.data[0]).toMatchObject({ id: 1, is_read: false, related_id: 7 });
  expect(JSON.stringify(r)).not.toMatch(/emailSent|email_sent|userId|user_id/);
});

test('unread count', async () => {
  prisma.notification.count.mockResolvedValue(3);
  expect(await service.unreadCount(4)).toEqual({ unread_count: 3 });
  expect(prisma.notification.count.mock.calls[0][0].where).toEqual({ userId: 4, isRead: false });
});

test('markRead updates only the caller\'s row; someone else\'s id is a plain 404', async () => {
  prisma.notification.updateMany.mockResolvedValue({ count: 1 });
  prisma.notification.findUnique.mockResolvedValue(row({ isRead: true }));
  expect((await service.markRead(4, 1)).is_read).toBe(true);
  expect(prisma.notification.updateMany.mock.calls[0][0].where).toEqual({ id: 1, userId: 4 });
  prisma.notification.updateMany.mockResolvedValue({ count: 0 });
  await expect(service.markRead(5, 1)).rejects.toMatchObject({ statusCode: 404 });
});

test('markAllRead and remove', async () => {
  prisma.notification.updateMany.mockResolvedValue({ count: 4 });
  expect(await service.markAllRead(4)).toEqual({ updated: 4 });
  expect(prisma.notification.updateMany.mock.calls[0][0].where).toEqual({ userId: 4, isRead: false });
  prisma.notification.deleteMany.mockResolvedValue({ count: 0 });
  await expect(service.remove(4, 9)).rejects.toMatchObject({ statusCode: 404 });
  expect(prisma.notification.deleteMany.mock.calls[0][0].where).toEqual({ id: 9, userId: 4 });
});