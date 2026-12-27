const prisma = require('../config/prisma');
const { toNumber } = require('../utils/serializers');
const { LAYERS } = require('../validators/map.validator');
const { outageStatus, endOf } = require('../utils/outageSerializers');

const LIMIT = 300; // per layer, so one busy layer cannot hide the others

const inBox = (bbox) => (bbox ? { longitude: { gte: bbox[0], lte: bbox[2] }, latitude: { gte: bbox[1], lte: bbox[3] } } : {});

const feature = (layer, id, lng, lat, properties) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [toNumber(lng), toNumber(lat)] }, // GeoJSON order: lng, lat
  properties: { layer, id, ...properties },
});

const WATER_LABEL = { pending: 'Unverified citizen report', verified: 'Verified by moderator' };

async function waterlogging(bbox) {
  const rows = await prisma.waterloggingReport.findMany({
    where: {
      isArchived: false,
      mergedIntoId: null,
      status: { in: ['pending', 'verified'] },
      ...inBox(bbox),
    },
    orderBy: { observedAt: 'desc' },
    take: LIMIT,
  });
  return rows.map((r) =>
    feature('waterlogging', r.id, r.longitude, r.latitude, {
      status: r.status,
      description: r.description,
      observed_at: r.observedAt,
      label: WATER_LABEL[r.status],
    }));
}

// Published notices that are ongoing now or start within 24 hours. An outage is shown at the centre
// of its area (areas are points in this system), so areas without coordinates are skipped.
async function outages(bbox) {
  const now = new Date();
  const rows = await prisma.outageNotice.findMany({
    where: {
      isCancelled: false, restoredAt: null, publishedAt: { not: null },
      startTime: { gte: new Date(now.getTime() - 2880 * 60 * 1000), lte: new Date(now.getTime() + 24 * 3600 * 1000) },
    },
    include: { area: true },
    orderBy: { startTime: 'asc' },
    take: LIMIT,
  });
  return rows
    .filter((r) => r.area && r.area.latitude != null && r.area.longitude != null && ['upcoming', 'ongoing'].includes(outageStatus(r, now)))
    .filter((r) => !bbox || (Number(r.area.longitude) >= bbox[0] && Number(r.area.longitude) <= bbox[2] && Number(r.area.latitude) >= bbox[1] && Number(r.area.latitude) <= bbox[3]))
    .map((r) =>
      feature('outages', r.id, r.area.longitude, r.area.latitude, {
        status: outageStatus(r, now), area: r.area.nameEn, start_time: r.startTime, end_time: endOf(r), source: r.source, label: 'Official notice',
      }));
}

const LOADERS = { waterlogging, city_reports: cityReports, lost_found: lostFound, outages };

// Spam and duplicate reports are hidden. Resolved problems are no longer shown.
async function cityReports(bbox) {
  const rows = await prisma.cityReport.findMany({
    where: { isSpam: false, duplicateOfId: null, status: { not: 'resolved' }, ...inBox(bbox) },
    orderBy: { createdAt: 'desc' },
    take: LIMIT,
  });
  return rows.map((r) =>
    feature('city_reports', r.id, r.longitude, r.latitude, {
      category: r.category, status: r.status, description: r.description, created_at: r.createdAt,
    }));
}

// Only active posts with a pinned location. The poster's identity is never included.
async function lostFound(bbox) {
  const where = { status: 'active', latitude: { not: null }, longitude: { not: null } };
  if (bbox) {
    where.longitude = { gte: bbox[0], lte: bbox[2] };
    where.latitude = { gte: bbox[1], lte: bbox[3] };
  }
  const rows = await prisma.lostFoundItem.findMany({ where, orderBy: { createdAt: 'desc' }, take: LIMIT });
  return rows.map((r) =>
    feature('lost_found', r.id, r.longitude, r.latitude, {
      item_type: r.itemType, item_name: r.itemName, category: r.category, event_date: r.eventDate.toISOString().slice(0, 10),
    }));
}

// FR-09 / FR-12: one map for all layers. A failing layer is reported, the others still load.
async function getMap({ layers = LAYERS, bbox } = {}) {
  const results = await Promise.allSettled(layers.map((l) => LOADERS[l](bbox)));
  const features = [];
  const counts = {};
  const failed = [];
  results.forEach((r, i) => {
    const name = layers[i];
    if (r.status === 'fulfilled') {
      counts[name] = r.value.length;
      features.push(...r.value);
    } else {
      failed.push(name);
      console.warn(`Map layer ${name} failed:`, r.reason && r.reason.message);
    }
  });
  return { type: 'FeatureCollection', features, counts, ...(failed.length ? { failed_layers: failed } : {}) };
}

module.exports = { getMap };