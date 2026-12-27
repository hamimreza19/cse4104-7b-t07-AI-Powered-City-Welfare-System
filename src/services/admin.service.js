const prisma = require('../config/prisma');
const { getPagination, paginated } = require('../utils/pagination');
const AppError = require('../utils/AppError');
const storage = require('./storage.service');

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

async function listUsers() {
  const { page, limit, skip } = getPagination({});
  const where = {};
  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      select: { id: true, fullName: true, email: true, role: true, isActive: true, createdAt: true },
    }),
    prisma.user.count({ where }),
  ]);
  return paginated(rows.map((user) => ({
    id: user.id,
    full_name: user.fullName,
    email: user.email,
    role: user.role,
    is_active: user.isActive,
    created_at: user.createdAt,
  })), total, page, limit);
}

async function updateUserRole(actorId, userId, role) {
  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, fullName: true, email: true, role: true, isActive: true },
    });
    if (!target) throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    if (target.role === role) {
      return {
        id: target.id,
        full_name: target.fullName,
        email: target.email,
        role: target.role,
        is_active: target.isActive,
      };
    }
    if (actorId === userId) {
      throw new AppError('You cannot change your own role.', 400, 'SELF_ROLE_CHANGE');
    }
    if (target.role === 'administrator' && role !== 'administrator') {
      const administratorCount = await tx.user.count({ where: { role: 'administrator' } });
      if (administratorCount <= 1) {
        throw new AppError('The last administrator cannot be demoted.', 409, 'LAST_ADMINISTRATOR');
      }
    }

    const updated = await tx.user.update({
      where: { id: userId },
      data: { role },
      select: { id: true, fullName: true, email: true, role: true, isActive: true },
    });
    await tx.moderationLog.create({
      data: {
        actorId,
        action: 'change_user_role',
        targetType: 'user',
        targetId: userId,
        note: `${target.role} -> ${role}`,
      },
    });
    return {
      id: updated.id,
      full_name: updated.fullName,
      email: updated.email,
      role: updated.role,
      is_active: updated.isActive,
    };
  });
}

async function updateUserStatus(actorId, userId, isActive) {
  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, fullName: true, email: true, role: true, isActive: true },
    });
    if (!target) throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    if (target.isActive === isActive) return { id: target.id, is_active: target.isActive };
    if (actorId === userId && !isActive) {
      throw new AppError('You cannot deactivate your own account.', 400, 'SELF_DEACTIVATION');
    }
    if (target.role === 'administrator' && !isActive) {
      const administratorCount = await tx.user.count({ where: { role: 'administrator' } });
      if (administratorCount <= 1) {
        throw new AppError('The last administrator cannot be deactivated.', 409, 'LAST_ADMINISTRATOR');
      }
    }

    const updated = await tx.user.update({
      where: { id: userId },
      data: { isActive },
      select: { id: true, isActive: true },
    });
    await tx.moderationLog.create({
      data: {
        actorId,
        action: isActive ? 'reactivate_user' : 'deactivate_user',
        targetType: 'user',
        targetId: userId,
        note: null,
      },
    });
    return { id: updated.id, is_active: updated.isActive };
  });
}

async function deleteUser(actorId, userId) {
  if (actorId === userId) {
    throw new AppError('You cannot delete your own account.', 400, 'SELF_DELETE');
  }

  const { photoUrls } = await prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    });
    if (!target) throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    if (target.role === 'administrator') {
      const administratorCount = await tx.user.count({ where: { role: 'administrator' } });
      if (administratorCount <= 1) {
        throw new AppError('The last administrator cannot be deleted.', 409, 'LAST_ADMINISTRATOR');
      }
    }

    const [waterReports, outageNotices, cityReports, items] = await Promise.all([
      tx.waterloggingReport.findMany({
        where: { userId },
        select: { id: true, photoUrl: true },
      }),
      tx.outageNotice.findMany({
        where: { createdById: userId },
        select: { id: true },
      }),
      tx.cityReport.findMany({
        where: { userId },
        select: { id: true, photoUrl: true },
      }),
      tx.lostFoundItem.findMany({
        where: { userId },
        select: { id: true, photoUrl: true },
      }),
    ]);

    const waterReportIds = waterReports.map((row) => row.id);
    const outageNoticeIds = outageNotices.map((row) => row.id);
    const cityReportIds = cityReports.map((row) => row.id);
    const itemIds = items.map((row) => row.id);
    const itemClaimCondition = itemIds.length ? [{ itemId: { in: itemIds } }] : [];
    const [cityUpdates, claims] = await Promise.all([
      tx.cityReportUpdate.findMany({
        where: {
          OR: [
            { updatedById: userId },
            ...(cityReportIds.length ? [{ reportId: { in: cityReportIds } }] : []),
          ],
        },
        select: { proofPhotoUrl: true },
      }),
      tx.claim.findMany({
        where: { OR: [{ claimantId: userId }, ...itemClaimCondition] },
        select: { id: true, itemId: true, status: true, proofPhotoUrl: true },
      }),
    ]);

    await tx.waterloggingNews.updateMany({
      where: { reviewedById: userId },
      data: { reviewedById: null },
    });
    await tx.waterloggingReport.updateMany({
      where: { reviewedById: userId },
      data: { reviewedById: null },
    });
    if (waterReportIds.length) {
      await tx.waterloggingReport.updateMany({
        where: { mergedIntoId: { in: waterReportIds } },
        data: { mergedIntoId: null },
      });
    }
    if (cityReportIds.length) {
      await tx.cityReport.updateMany({
        where: { duplicateOfId: { in: cityReportIds } },
        data: { duplicateOfId: null },
      });
    }
    await tx.claim.deleteMany({
      where: { OR: [{ claimantId: userId }, ...itemClaimCondition] },
    });
    const claimedOtherItemIds = [...new Set(
      claims
        .filter((claim) => claim.status === 'approved' && !itemIds.includes(claim.itemId))
        .map((claim) => claim.itemId)
    )];
    if (claimedOtherItemIds.length) {
      const remainingApprovedClaims = await tx.claim.findMany({
        where: { itemId: { in: claimedOtherItemIds }, status: 'approved' },
        select: { itemId: true },
      });
      const stillClaimedItemIds = new Set(remainingApprovedClaims.map((claim) => claim.itemId));
      const releaseItemIds = claimedOtherItemIds.filter((id) => !stillClaimedItemIds.has(id));
      if (releaseItemIds.length) {
        await tx.lostFoundItem.updateMany({
          where: { id: { in: releaseItemIds }, status: 'claimed' },
          data: { status: 'active' },
        });
      }
    }
    await tx.claim.updateMany({
      where: { reviewedById: userId },
      data: { reviewedById: null },
    });
    await tx.cityReportUpdate.deleteMany({
      where: {
        OR: [
          { updatedById: userId },
          ...(cityReportIds.length ? [{ reportId: { in: cityReportIds } }] : []),
        ],
      },
    });
    if (itemIds.length) {
      await tx.lostFoundMatch.deleteMany({
        where: { OR: [{ lostItemId: { in: itemIds } }, { foundItemId: { in: itemIds } }] },
      });
    }
    await tx.lostFoundMessage.deleteMany({
      where: {
        OR: [
          { senderId: userId },
          { receiverId: userId },
          ...(itemIds.length ? [{ itemId: { in: itemIds } }] : []),
        ],
      },
    });
    await tx.listingReport.deleteMany({
      where: {
        OR: [
          { reporterId: userId },
          ...(itemIds.length ? [{ itemId: { in: itemIds } }] : []),
        ],
      },
    });
    await tx.waterloggingReport.deleteMany({ where: { userId } });
    await tx.cityReport.deleteMany({ where: { userId } });
    await tx.lostFoundItem.deleteMany({ where: { userId } });
    await tx.outageObservation.deleteMany({ where: { userId } });
    await tx.outageNotice.deleteMany({ where: { createdById: userId } });
    await tx.areaSubscription.deleteMany({ where: { userId } });

    const relatedNotifications = [
      ...(waterReportIds.length ? [{ relatedType: 'waterlogging_report', relatedId: { in: waterReportIds } }] : []),
      ...(cityReportIds.length ? [{ relatedType: 'city_report', relatedId: { in: cityReportIds } }] : []),
      ...(outageNoticeIds.length ? [{ relatedType: 'outage_notice', relatedId: { in: outageNoticeIds } }] : []),
      ...(itemIds.length ? [{ relatedType: 'lost_found_item', relatedId: { in: itemIds } }] : []),
      ...(
        claims.some((claim) => !itemIds.includes(claim.itemId))
          ? [{
              type: 'claim_update',
              relatedType: 'lost_found_item',
              relatedId: { in: [...new Set(claims
                .filter((claim) => !itemIds.includes(claim.itemId))
                .map((claim) => claim.itemId))] },
            }]
          : []
      ),
    ];
    await tx.notification.deleteMany({
      where: { OR: [{ userId }, ...relatedNotifications] },
    });

    const relatedLogs = [
      { actorId: userId },
      { targetType: 'user', targetId: userId },
      ...(waterReportIds.length ? [{ targetType: 'waterlogging_report', targetId: { in: waterReportIds } }] : []),
      ...(cityReportIds.length ? [{ targetType: 'city_report', targetId: { in: cityReportIds } }] : []),
      ...(outageNoticeIds.length ? [{ targetType: 'outage_notice', targetId: { in: outageNoticeIds } }] : []),
      ...(itemIds.length ? [{ targetType: 'lost_found_item', targetId: { in: itemIds } }] : []),
      ...(claims.length ? [{ targetType: 'claim', targetId: { in: claims.map((row) => row.id) } }] : []),
    ];
    await tx.moderationLog.deleteMany({ where: { OR: relatedLogs } });
    await tx.moderationLog.create({
      data: {
        actorId,
        action: 'delete_user',
        targetType: 'user',
        targetId: userId,
        note: 'User and linked records permanently deleted.',
      },
    });
    await tx.user.delete({ where: { id: userId } });

    return {
      photoUrls: [
        ...waterReports.map((row) => row.photoUrl),
        ...cityReports.map((row) => row.photoUrl),
        ...items.map((row) => row.photoUrl),
        ...cityUpdates.map((row) => row.proofPhotoUrl),
        ...claims.map((row) => row.proofPhotoUrl),
      ].filter(Boolean),
    };
  });

  const files = await storage.deleteImages(photoUrls);
  return {
    deleted: true,
    uploaded_files_deleted: files.deleted,
    uploaded_file_cleanup_failures: files.failed.length,
  };
}

module.exports = { dashboard, listLogs, listUsers, updateUserRole, updateUserStatus, deleteUser };