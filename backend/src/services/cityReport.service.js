const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const { getPagination, paginated } = require('../utils/pagination');
const { guessAreaId } = require('../utils/nearestArea');
const { serializeCityReport, STATUS_LABELS } = require('../utils/cityReportSerializers');
const gemini = require('./gemini.service');

const AREA = { select: { id: true, nameEn: true, nameBn: true } };
const AUTHORITY = { select: { id: true, name: true } };
const NEARBY_DEGREES = 0.001; // about 110 m
const DUPLICATE_DAYS = 14;

// FR-30: the only allowed order. Each step moves forward by one.
const NEXT_STATUS = {
  submitted: 'under_review',
  under_review: 'forwarded',
  forwarded: 'in_progress',
  in_progress: 'resolved',
};

const isModerator = (user) => user.role === 'moderator' || user.role === 'administrator';

// FR-25: a citizen reports a problem. The photo is required.
async function createReport(userId, body, images = []) {
  if (!images[0]) throw new AppError('A photo of the problem is required.', 400, 'PHOTO_REQUIRED');

  let areaId = body.area_id ?? null;
  if (areaId) {
    const area = await prisma.area.findUnique({ where: { id: areaId }, select: { id: true } });
    if (!area) throw new AppError('Area not found.', 404, 'AREA_NOT_FOUND');
  } else {
    areaId = await guessAreaId(prisma, body.lat, body.lng);
  }

  const report = await prisma.cityReport.create({
    data: {
      userId,
      areaId,
      category: body.category || 'other',
      description: body.description,
      photoUrl: images[0],
      latitude: body.lat,
      longitude: body.lng,
      status: 'submitted',
    },
    include: { area: AREA },
  });

  queueAnalysis(report.id); // runs after the response is sent (FR-26)
  return serializeCityReport(report);
}

// Gemini runs in the background. A failure only means the AI suggestion stays empty (NFR-21).
function queueAnalysis(reportId) {
  if (!gemini.isEnabled()) return;
  setImmediate(() => {
    runAnalysis(reportId).catch((err) => console.warn('AI analysis failed:', err.message));
  });
}

async function runAnalysis(reportId) {
  const report = await prisma.cityReport.findUnique({ where: { id: reportId } });
  if (!report) return null;
  const result = await gemini.analyzeCityReport({ description: report.description, photoUrl: report.photoUrl });
  if (!result) return null;
  return prisma.cityReport.update({
    where: { id: reportId },
    data: { aiCategory: result.category, aiSummary: result.summary, aiSeverity: result.severity },
  });
}

// FR-27: reports close to this one, of the same category, from the last two weeks
async function findPossibleDuplicates(report) {
  const since = new Date(Date.now() - DUPLICATE_DAYS * 24 * 3600 * 1000);
  const lat = Number(report.latitude);
  const lng = Number(report.longitude);
  const rows = await prisma.cityReport.findMany({
    where: {
      id: { not: report.id },
      category: report.category,
      isSpam: false,
      status: { not: 'resolved' },
      createdAt: { gte: since },
      latitude: { gte: lat - NEARBY_DEGREES, lte: lat + NEARBY_DEGREES },
      longitude: { gte: lng - NEARBY_DEGREES, lte: lng + NEARBY_DEGREES },
    },
    select: { id: true },
    take: 10,
  });
  return rows.map((r) => r.id);
}

// FR-31: citizens see their own reports. Moderators see all reports.
async function listReports(user, query) {
  const { page, limit, skip } = getPagination(query);
  const moderator = isModerator(user);
  const where = {};
  if (!moderator) where.userId = user.id;
  else if (!query.include_spam) where.isSpam = false;
  if (query.status) where.status = query.status;
  if (query.category) where.category = query.category;
  if (query.area_id) where.areaId = query.area_id;

  const [items, total] = await Promise.all([
    prisma.cityReport.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: { area: AREA, forwardedTo: AUTHORITY, ...(moderator ? { user: { select: { id: true, fullName: true } } } : {}) },
    }),
    prisma.cityReport.count({ where }),
  ]);
  return paginated(items.map((r) => serializeCityReport(r, { moderator })), total, page, limit);
}

async function getReport(user, id) {
  const moderator = isModerator(user);
  const report = await prisma.cityReport.findUnique({
    where: { id },
    include: {
      area: AREA,
      forwardedTo: AUTHORITY,
      user: { select: { id: true, fullName: true } },
      updates: { orderBy: { createdAt: 'asc' } },
    },
  });
  // A citizen asking for someone else's report gets 404, so ids cannot be probed
  if (!report || (!moderator && report.userId !== user.id)) {
    throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
  }
  const out = serializeCityReport(report, { moderator });
  if (moderator) out.possible_duplicate_ids = await findPossibleDuplicates(report);
  return out;
}

// POST /:id/analyze: a moderator asks Gemini again
async function analyzeAgain(id) {
  const report = await prisma.cityReport.findUnique({ where: { id } });
  if (!report) throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
  if (!gemini.isEnabled()) {
    throw new AppError('AI analysis is not available right now. You can still review the report by hand.', 503, 'AI_UNAVAILABLE');
  }
  const updated = await runAnalysis(id);
  if (!updated) {
    throw new AppError('The AI service did not answer. Try again later.', 503, 'AI_UNAVAILABLE');
  }
  return {
    category: updated.aiCategory,
    summary: updated.aiSummary,
    severity: updated.aiSeverity,
    duplicate_ids: await findPossibleDuplicates(updated),
    label: 'Suggested by AI',
  };
}

async function loadForChange(tx, id) {
  const report = await tx.cityReport.findUnique({ where: { id } });
  if (!report) throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
  if (report.isSpam) throw new AppError('This report was removed as spam.', 409, 'REPORT_REMOVED');
  return report;
}

function notifyCitizen(tx, report, status, note) {
  return tx.notification.create({
    data: {
      userId: report.userId,
      type: 'report_update',
      title: `Your report is now: ${STATUS_LABELS[status]}`,
      message: note ? note.slice(0, 200) : `The status of your city report changed to ${STATUS_LABELS[status]}.`,
      relatedType: 'city_report',
      relatedId: report.id,
    },
  });
}

// FR-30 / FR-33: move one step forward, with a note, and a proof photo when resolved
async function updateStatus(moderatorId, id, { status, note }, proofUrl) {
  return prisma.$transaction(async (tx) => {
    const report = await loadForChange(tx, id);

    if (NEXT_STATUS[report.status] !== status) {
      const expected = NEXT_STATUS[report.status];
      throw new AppError(
        expected === 'forwarded'
          ? 'Forward the report to the City Corporation first.'
          : expected
            ? `The next status after "${report.status}" is "${expected}".`
            : 'This report is already resolved.',
        409,
        'INVALID_STATUS_FLOW'
      );
    }
    if (status === 'resolved' && !proofUrl) {
      throw new AppError('A proof photo is required to mark a report as resolved.', 400, 'PROOF_REQUIRED');
    }

    const updated = await tx.cityReport.update({
      where: { id },
      data: { status },
      include: { area: AREA, forwardedTo: AUTHORITY },
    });
    await tx.cityReportUpdate.create({
      data: { reportId: id, updatedById: moderatorId, newStatus: status, note: note ?? null, proofPhotoUrl: proofUrl ?? null },
    });
    await tx.moderationLog.create({
      data: { actorId: moderatorId, action: 'status_change', targetType: 'city_report', targetId: id, note: `${report.status} -> ${status}` },
    });
    await notifyCitizen(tx, report, status, note);
    return serializeCityReport(updated, { moderator: true });
  });
}

// FR-29: forward to the City Corporation (or another authority)
async function forwardReport(moderatorId, id, { authority_id, note }) {
  return prisma.$transaction(async (tx) => {
    const report = await loadForChange(tx, id);
    if (NEXT_STATUS[report.status] !== 'forwarded') {
      throw new AppError('Only a report that is "under_review" can be forwarded.', 409, 'INVALID_STATUS_FLOW');
    }
    const authority = await tx.authority.findUnique({ where: { id: authority_id }, select: { id: true, name: true } });
    if (!authority) throw new AppError('Authority not found.', 404, 'AUTHORITY_NOT_FOUND');

    const updated = await tx.cityReport.update({
      where: { id },
      data: { status: 'forwarded', forwardedToId: authority.id },
      include: { area: AREA, forwardedTo: AUTHORITY },
    });
    await tx.cityReportUpdate.create({
      data: { reportId: id, updatedById: moderatorId, newStatus: 'forwarded', note: note ?? `Forwarded to ${authority.name}` },
    });
    await tx.moderationLog.create({
      data: { actorId: moderatorId, action: 'forward', targetType: 'city_report', targetId: id, note: authority.name },
    });
    await notifyCitizen(tx, report, 'forwarded', note);
    return serializeCityReport(updated, { moderator: true });
  });
}

// FR-28: remove spam. The row stays for the audit trail but is hidden from lists.
async function removeSpam(moderatorId, id, reason) {
  await prisma.$transaction(async (tx) => {
    const report = await tx.cityReport.findUnique({ where: { id } });
    if (!report) throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
    if (report.isSpam) throw new AppError('This report is already removed.', 409, 'REPORT_REMOVED');
    await tx.cityReport.update({ where: { id }, data: { isSpam: true } });
    await tx.moderationLog.create({
      data: { actorId: moderatorId, action: 'remove_spam', targetType: 'city_report', targetId: id, note: reason ?? null },
    });
  });
}

// FR-32: area-wise counts for the authority
async function summary({ area_id, category }) {
  const where = { isSpam: false };
  if (area_id) where.areaId = area_id;
  if (category) where.category = category;

  const groups = await prisma.cityReport.groupBy({
    by: ['areaId', 'category', 'status'],
    where,
    _count: { _all: true },
  });
  const areaIds = [...new Set(groups.map((g) => g.areaId).filter((v) => v != null))];
  const areas = areaIds.length
    ? await prisma.area.findMany({ where: { id: { in: areaIds } }, select: { id: true, nameEn: true, nameBn: true } })
    : [];
  const areaById = new Map(areas.map((a) => [a.id, a]));

  const totals = { by_status: {}, by_category: {} };
  const perArea = new Map();
  for (const g of groups) {
    const n = g._count._all;
    totals.by_status[g.status] = (totals.by_status[g.status] || 0) + n;
    totals.by_category[g.category] = (totals.by_category[g.category] || 0) + n;

    const key = g.areaId ?? 0;
    if (!perArea.has(key)) {
      const a = areaById.get(g.areaId);
      perArea.set(key, {
        area: a ? { id: a.id, name_en: a.nameEn, name_bn: a.nameBn } : null,
        total: 0,
        open: 0,
        by_category: {},
      });
    }
    const row = perArea.get(key);
    row.total += n;
    if (g.status !== 'resolved') row.open += n;
    row.by_category[g.category] = (row.by_category[g.category] || 0) + n;
  }
  const areasOut = [...perArea.values()].sort((a, b) => b.open - a.open);
  return { totals, areas: areasOut };
}

module.exports = {
  createReport, listReports, getReport, analyzeAgain, updateStatus, forwardReport, removeSpam, summary,
  runAnalysis, findPossibleDuplicates, NEXT_STATUS,
};