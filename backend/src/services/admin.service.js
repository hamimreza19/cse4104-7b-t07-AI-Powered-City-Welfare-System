const prisma = require('../config/prisma');
const { getPagination, paginated } = require('../utils/pagination');

const DAY = 24 * 3600 * 1000;
const dayStart = (s) => new Date(`${s}T00:00:00+06:00`); // Bangladesh time
const dayEnd = (s) => new Date(`${s}T23:59:59.999+06:00`);

// groupBy rows -> { value: count }, with every expected value present (0 when none)
function tally(rows, key, expected = []) {
  const out = Object.fromEntries(expected.map((k) => [k, 0]));
  for (const r of rows) out[r[key]] = r._count._all;
  return out;
}

// FR-57: a summary of the whole system for administrators
async function dashboard(now = new Date()) {
  const week = new Date(now.getTime() - 7 * DAY);

  const [users, activeUsers, water, city, items, claimsPending, reportsPending, newReports, newUsers, unreadAll, flaggedCity] =
    await Promise.all([
      prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
      prisma.user.count({ where: { isActive: true } }),
      prisma.waterloggingReport.groupBy({ by: ['status'], where: { isArchived: false, mergedIntoId: null }, _count: { _all: true } }),
      prisma.cityReport.groupBy({ by: ['status'], where: { isSpam: false }, _count: { _all: true } }),
      prisma.lostFoundItem.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.claim.count({ where: { status: 'pending' } }),
      prisma.listingReport.count({ where: { status: 'pending' } }),
      Promise.all([
        prisma.waterloggingReport.count({ where: { createdAt: { gte: week } } }),
        prisma.cityReport.count({ where: { createdAt: { gte: week } } }),
        prisma.lostFoundItem.count({ where: { createdAt: { gte: week } } }),
      ]),
      prisma.user.count({ where: { createdAt: { gte: week } } }),
      prisma.notification.count({ where: { isRead: false } }),
      prisma.cityReport.count({ where: { isSpam: true } }),
    ]);

  return {
    generated_at: now,
    users: { total: users.reduce((s, r) => s + r._count._all, 0), active: activeUsers, by_role: tally(users, 'role', ['citizen', 'moderator', 'administrator']) },
    waterlogging: { by_status: tally(water, 'status', ['pending', 'verified', 'rejected']) },
    city_reports: { by_status: tally(city, 'status', ['submitted', 'under_review', 'forwarded', 'in_progress', 'resolved']), spam_removed: flaggedCity },
    lost_found: { by_status: tally(items, 'status', ['active', 'claimed', 'returned', 'removed']), pending_claims: claimsPending, pending_listing_reports: reportsPending },
    last_7_days: { new_users: newUsers, waterlogging_reports: newReports[0], city_reports: newReports[1], lost_found_posts: newReports[2] },
    notifications: { unread_total: unreadAll },
  };
}

// FR-54: the moderation audit trail
async function listLogs(query) {
  const { page, limit, skip } = getPagination(query, 20, 100);
  const where = {};
  if (query.action) where.action = query.action;
  if (query.target_type) where.targetType = query.target_type;
  if (query.actor_id) where.actorId = query.actor_id;
  if (query.from || query.to) {
    where.createdAt = {};
    if (query.from) where.createdAt.gte = dayStart(query.from);
    if (query.to) where.createdAt.lte = dayEnd(query.to);
  }

  const [rows, total] = await Promise.all([
    prisma.moderationLog.findMany({
      where, orderBy: { createdAt: 'desc' }, skip, take: limit,
      include: { actor: { select: { id: true, fullName: true, role: true } } },
    }),
    prisma.moderationLog.count({ where }),
  ]);

  const data = rows.map((l) => ({
    id: l.id,
    action: l.action,
    target_type: l.targetType,
    target_id: l.targetId,
    note: l.note ?? null,
    actor: l.actor ? { id: l.actor.id, full_name: l.actor.fullName, role: l.actor.role } : { id: l.actorId },
    created_at: l.createdAt,
  }));
  return paginated(data, total, page, limit);
}

module.exports = { dashboard, listLogs };