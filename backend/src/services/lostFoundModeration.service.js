const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const { getPagination, paginated } = require('../utils/pagination');
const { serializeItem } = require('../utils/lostFoundSerializers');

// FR-52: the moderation queue. Flagged = has at least one pending report.
async function queue(query) {
  const { page, limit, skip } = getPagination(query);
  const where = { status: { not: 'removed' } };
  if (query.flagged) where.reports = { some: { status: 'pending' } };

  const [items, total] = await Promise.all([
    prisma.lostFoundItem.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: {
        area: { select: { id: true, nameEn: true, nameBn: true } },
        user: { select: { id: true, fullName: true } },
        reports: { where: { status: 'pending' }, select: { id: true, reason: true, createdAt: true }, take: 5 },
        _count: { select: { claims: { where: { status: 'pending' } } } },
      },
    }),
    prisma.lostFoundItem.count({ where }),
  ]);

  const rows = items.map((i) => ({
    ...serializeItem(i, { moderator: true }),
    pending_reports: i.reports.map((r) => ({ id: r.id, reason: r.reason, created_at: r.createdAt })),
    pending_claims: i._count ? i._count.claims : 0,
  }));
  return paginated(rows, total, page, limit);
}

// FR-52 / FR-54: remove a suspicious post. The row is kept; the action is logged.
async function removeItem(moderatorId, id, reason) {
  await prisma.$transaction(async (tx) => {
    const item = await tx.lostFoundItem.findUnique({ where: { id } });
    if (!item) throw new AppError('Item not found.', 404, 'ITEM_NOT_FOUND');
    if (item.status === 'removed') throw new AppError('This post is already removed.', 409, 'ITEM_REMOVED');

    await tx.lostFoundItem.update({ where: { id }, data: { status: 'removed' } });
    await tx.listingReport.updateMany({ where: { itemId: id, status: 'pending' }, data: { status: 'verified' } });
    await tx.moderationLog.create({
      data: { actorId: moderatorId, action: 'remove_item', targetType: 'lost_found_item', targetId: id, note: reason },
    });
    await tx.notification.create({
      data: {
        userId: item.userId,
        type: 'listing_removed',
        title: 'Your post was removed',
        message: `A moderator removed your post "${item.itemName}". Reason: ${reason}`.slice(0, 500),
        relatedType: 'lost_found_item',
        relatedId: id,
      },
    });
  });
}

module.exports = { queue, removeItem };