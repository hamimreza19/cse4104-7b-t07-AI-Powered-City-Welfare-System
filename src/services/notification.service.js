const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const { getPagination, paginated } = require('../utils/pagination');

// A user only ever sees their own notifications. The email_sent flag is internal and not returned.
function serialize(n) {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    message: n.message,
    related_type: n.relatedType ?? null,
    related_id: n.relatedId ?? null,
    is_read: n.isRead,
    created_at: n.createdAt,
  };
}

async function list(userId, query) {
  const { page, limit, skip } = getPagination(query);
  const where = { userId };
  if (query.is_read !== undefined) where.isRead = query.is_read;
  if (query.type) where.type = query.type;

  const [rows, total, unread] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: limit }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId, isRead: false } }),
  ]);
  return { ...paginated(rows.map(serialize), total, page, limit), unread_count: unread };
}

async function unreadCount(userId) {
  return { unread_count: await prisma.notification.count({ where: { userId, isRead: false } }) };
}

// Someone else's notification looks the same as a missing one (404), so ids cannot be probed.
async function markRead(userId, id) {
  const { count } = await prisma.notification.updateMany({ where: { id, userId }, data: { isRead: true } });
  if (!count) throw new AppError('Notification not found.', 404, 'NOTIFICATION_NOT_FOUND');
  const n = await prisma.notification.findUnique({ where: { id } });
  return serialize(n);
}

async function markAllRead(userId) {
  const { count } = await prisma.notification.updateMany({ where: { userId, isRead: false }, data: { isRead: true } });
  return { updated: count };
}

async function remove(userId, id) {
  const { count } = await prisma.notification.deleteMany({ where: { id, userId } });
  if (!count) throw new AppError('Notification not found.', 404, 'NOTIFICATION_NOT_FOUND');
}

module.exports = { list, unreadCount, markRead, markAllRead, remove, serialize };