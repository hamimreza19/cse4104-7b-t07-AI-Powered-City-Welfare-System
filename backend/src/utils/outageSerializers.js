// Outage responses. Official notices and citizen observations are kept apart (FR-20):
// a notice has kind "official", an observation always has verification "unconfirmed".

const toNumber = (v) => (v === null || v === undefined ? null : Number(v));
const areaNames = (area) => (area ? { name_en: area.nameEn, name_bn: area.nameBn } : null);

// draft -> published -> restored, or cancelled at any point before restored
function noticeStatus(n) {
  if (n.isCancelled) return 'cancelled';
  if (n.restoredAt) return 'restored';
  if (n.publishedAt) return 'published';
  return 'draft';
}

function serializeNotice(n) {
  const start = new Date(n.startTime);
  return {
    kind: 'official',
    id: n.id,
    status: noticeStatus(n),
    authority_id: n.authorityId,
    authority: n.authority ? { name: n.authority.name, type: n.authority.type } : null,
    area_id: n.areaId,
    area: areaNames(n.area),
    start_time: n.startTime,
    end_time: new Date(start.getTime() + n.durationMinutes * 60 * 1000),
    duration_minutes: n.durationMinutes,
    reason: n.reason ?? null,
    source: n.source,
    published_at: n.publishedAt ?? null,
    restored_at: n.restoredAt ?? null,
    created_at: n.createdAt,
  };
}

// Public coordinates are rounded to 3 decimals (about 100 m) so a home is not pinpointed
const round3 = (v) => (v === null || v === undefined ? null : Math.round(Number(v) * 1000) / 1000);

function serializeObservation(o) {
  return {
    kind: 'observation',
    id: o.id,
    verification: 'unconfirmed',
    area_id: o.areaId,
    area: areaNames(o.area),
    latitude: round3(o.latitude),
    longitude: round3(o.longitude),
    description: o.description ?? null,
    observed_at: o.observedAt,
  };
}

module.exports = { noticeStatus, serializeNotice, serializeObservation, toNumber };