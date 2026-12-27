const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const { getPagination, paginated } = require('../utils/pagination');
const { toNumber } = require('../utils/serializers');
const { serializeReport, serializeMarker } = require('../utils/waterloggingSerializers');

const AREA_SELECT = { select: { id: true, nameEn: true, nameBn: true } };
const NEAREST_AREA_MAX_KM = 15;
const MAP_LIMIT = 500;

// Bangladesh is UTC+6 all year, so a YYYY-MM-DD date starts at 00:00 +06:00
const dayStart = (value) => (value instanceof Date ? value : new Date(`${value}T00:00:00+06:00`));
const dayEnd = (value) => (value instanceof Date ? value : new Date(`${value}T23:59:59.999+06:00`));

function distanceKm(lat1, lng1, lat2, lng2) {
  const rad = (d) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

// If the citizen did not choose an area, use the closest one (null if none is near)
async function guessAreaId(lat, lng) {
  const areas = await prisma.area.findMany({ select: { id: true, latitude: true, longitude: true } });
  let best = null;
  for (const a of areas) {
    if (a.latitude == null || a.longitude == null) continue;
    const d = distanceKm(lat, lng, toNumber(a.latitude), toNumber(a.longitude));
    if (d <= NEAREST_AREA_MAX_KM && (!best || d < best.d)) best = { id: a.id, d };
  }
  return best ? best.id : null;
}

// FR-05: a citizen submits a report. It starts as "pending" (unverified) until a moderator checks it.
async function createReport(userId, body, images = []) {
  let areaId = body.area_id ?? null;
  if (areaId) {
    const area = await prisma.area.findUnique({ where: { id: areaId }, select: { id: true } });
    if (!area) throw new AppError('Area not found.', 404, 'AREA_NOT_FOUND');
  } else {
    areaId = await guessAreaId(body.lat, body.lng);
  }

  const report = await prisma.waterloggingReport.create({
    data: {
      userId,
      areaId,
      latitude: body.lat,
      longitude: body.lng,
      description: body.description,
      photoUrl: images[0] ?? null, // the schema stores one photo per report
      observedAt: body.datetime,
      status: 'pending',
    },
    include: { area: AREA_SELECT },
  });
  return serializeReport(report);
}

// FR-06: public list. Rejected, merged and removed reports are never shown.
async function listReports(query) {
  const { page, limit, skip } = getPagination(query);
  const where = {
    isArchived: false,
    mergedIntoId: null,
    status: query.status ? query.status : { in: ['pending', 'verified'] },
  };
  if (query.area_id) where.areaId = query.area_id;
  if (query.from || query.to) {
    where.observedAt = {};
    if (query.from) where.observedAt.gte = dayStart(query.from);
    if (query.to) where.observedAt.lte = dayEnd(query.to);
  }

  const [items, total] = await Promise.all([
    prisma.waterloggingReport.findMany({
      where,
      orderBy: { observedAt: 'desc' },
      skip,
      take: limit,
      include: { area: AREA_SELECT },
    }),
    prisma.waterloggingReport.count({ where }),
  ]);
  return paginated(items.map(serializeReport), total, page, limit);
}

// FR-07: map markers as GeoJSON. Verified and pending are shown, with different labels.
async function mapMarkers({ bbox, status }) {
  const where = {
    isArchived: false,
    mergedIntoId: null,
    status: status ? status : { in: ['pending', 'verified'] },
  };
  if (bbox) {
    const [minLng, minLat, maxLng, maxLat] = Array.isArray(bbox)
      ? bbox
      : [bbox.minLng, bbox.minLat, bbox.maxLng, bbox.maxLat];
    where.longitude = { gte: minLng, lte: maxLng };
    where.latitude = { gte: minLat, lte: maxLat };
  }
  const rows = await prisma.waterloggingReport.findMany({
    where,
    orderBy: { observedAt: 'desc' },
    take: MAP_LIMIT,
  });
  return { type: 'FeatureCollection', features: rows.map(serializeMarker) };
}

async function findActive(tx, id) {
  const report = await tx.waterloggingReport.findUnique({ where: { id } });
  if (!report || report.isArchived || report.mergedIntoId) {
    throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
  }
  return report;
}

// FR-08: a moderator verifies or rejects. The change and the audit log are saved together.
async function verifyReport(moderatorId, id, { status, note }) {
  return prisma.$transaction(async (tx) => {
    const report = await findActive(tx, id);

    const updated = await tx.waterloggingReport.update({
      where: { id },
      data: { status, reviewedById: moderatorId, reviewedAt: new Date() },
      include: { area: AREA_SELECT },
    });

    await tx.moderationLog.create({
      data: {
        actorId: moderatorId,
        action: status === 'verified' ? 'verify' : status === 'rejected' ? 'reject' : 'reset',
        targetType: 'waterlogging_report',
        targetId: id,
        note: note ?? null,
      },
    });

    // FR-11: tell subscribers of the area when a report becomes verified
    if (status === 'verified' && report.status !== 'verified' && updated.areaId) {
      const subs = await tx.areaSubscription.findMany({
        where: { areaId: updated.areaId, topic: 'waterlogging' },
        select: { userId: true },
      });
      if (subs.length) {
        const name = updated.area ? updated.area.nameEn : 'your area';
        await tx.notification.createMany({
          data: subs.map((s) => ({
            userId: s.userId,
            type: 'flood_alert',
            title: `Waterlogging reported in ${name}`,
            message: updated.description.slice(0, 200),
            relatedType: 'waterlogging_report',
            relatedId: id,
          })),
        });
      }
    }
    return serializeReport(updated);
  });
}

// FR-09: merge a duplicate into another report
async function mergeReport(moderatorId, id, { target_id }) {
  if (id === target_id) {
    throw new AppError('A report cannot be merged into itself.', 400, 'INVALID_MERGE');
  }
  return prisma.$transaction(async (tx) => {
    await findActive(tx, id);
    await findActive(tx, target_id); // the target must also be a live report

    const merged = await tx.waterloggingReport.update({
      where: { id },
      data: { mergedIntoId: target_id, isArchived: true, reviewedById: moderatorId, reviewedAt: new Date() },
      include: { area: AREA_SELECT },
    });
    await tx.moderationLog.create({
      data: {
        actorId: moderatorId,
        action: 'merge',
        targetType: 'waterlogging_report',
        targetId: id,
        note: `Merged into report ${target_id}`,
      },
    });
    return { ...serializeReport(merged), merged_into: target_id };
  });
}

// FR-10: remove a false report. It is kept in the database (rejected and archived) for the audit trail.
async function removeReport(moderatorId, id, reason) {
  await prisma.$transaction(async (tx) => {
    await findActive(tx, id);
    await tx.waterloggingReport.update({
      where: { id },
      data: { status: 'rejected', isArchived: true, reviewedById: moderatorId, reviewedAt: new Date() },
    });
    await tx.moderationLog.create({
      data: {
        actorId: moderatorId,
        action: 'remove',
        targetType: 'waterlogging_report',
        targetId: id,
        note: reason ?? null,
      },
    });
  });
}

module.exports = { createReport, listReports, mapMarkers, verifyReport, mergeReport, removeReport };