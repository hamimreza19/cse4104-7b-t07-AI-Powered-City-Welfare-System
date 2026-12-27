// Outage responses. Official notices and citizen observations are kept apart (FR-20):
// a notice has kind "official", an observation always has verification "unconfirmed".

const toNumber = (v) => (v === null || v === undefined ? null : Number(v));
const areaNames = (area) => (area ? { name_en: area.nameEn, name_bn: area.nameBn } : null);

function endOf(n) {
  return new Date(new Date(n.startTime).getTime() + n.durationMinutes * 60 * 1000);
}

function outageStatus(n, now = new Date()) {
  if (n.isCancelled) return 'cancelled';
  if (n.restoredAt) return 'restored';
  if (!n.publishedAt) return 'draft';
  const start = new Date(n.startTime);
  const end = endOf(n);
  if (now < start) return 'upcoming';
  if (now < end) return 'ongoing';
  return 'ended';
}

function formatBD(value) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(value));
}

function serializeOutage(n, { moderator = false, now = new Date() } = {}) {
  const out = {
    id: n.id,
    status: outageStatus(n, now),
    authority_id: n.authorityId,
    authority: n.authority ? { name: n.authority.name } : null,
    area_id: n.areaId,
    area: areaNames(n.area),
    start_time: n.startTime,
    end_time: endOf(n),
    duration_minutes: n.durationMinutes,
    reason: n.reason ?? null,
    source: n.source,
    restored_at: n.restoredAt ?? null,
  };
  if (moderator) {
    out.created_by = n.createdBy ? { id: n.createdBy.id, full_name: n.createdBy.fullName } : null;
    out.published_at = n.publishedAt ?? null;
  }
  return out;
}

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

module.exports = {
  noticeStatus,
  serializeNotice,
  serializeObservation,
  toNumber,
  outageStatus,
  endOf,
  serializeOutage,
  formatBD,
};