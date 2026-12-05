// Turns database rows (camelCase, Decimal) into API responses (snake_case, numbers).
// The API field names follow the API Design Document: full_name, name_en, area_id ...

const toNumber = (v) => (v === null || v === undefined ? null : Number(v));

const areaNames = (area) => (area ? { name_en: area.nameEn, name_bn: area.nameBn } : null);

// ---------- users and areas ----------

// phone is private (NFR-11): it is only included for the owner's own profile
function serializeUser(user, { withPhone = false } = {}) {
  const out = {
    id: user.id,
    full_name: user.fullName,
    email: user.email,
    role: user.role,
    language: user.preferredLanguage,
    created_at: user.createdAt,
  };
  if (withPhone) out.phone = user.phone ?? null;
  return out;
}

function serializeArea(area) {
  return {
    id: area.id,
    name_en: area.nameEn,
    name_bn: area.nameBn,
    latitude: toNumber(area.latitude),
    longitude: toNumber(area.longitude),
  };
}

function serializeSubscription(sub) {
  const out = {
    id: sub.id,
    area_id: sub.areaId,
    topic: sub.topic,
    created_at: sub.createdAt,
  };
  if (sub.area) out.area = areaNames(sub.area);
  return out;
}

// ---------- waterlogging ----------

// For the person who submitted it and for moderators. The reporter's identity is not included.
function serializeReport(r) {
  return {
    id: r.id,
    source: 'citizen',
    area_id: r.areaId,
    description: r.description,
    latitude: toNumber(r.latitude),
    longitude: toNumber(r.longitude),
    photo_url: r.photoUrl,
    observed_at: r.observedAt,
    status: r.status,
    reviewed_at: r.reviewedAt ?? null,
    merged_into: r.mergedIntoId ?? null,
    is_archived: r.isArchived,
    created_at: r.createdAt,
  };
}

// Public list: "verification" is the label required by FR-09 (verified or pending)
function serializePublicReport(r) {
  return {
    source: 'citizen',
    id: r.id,
    description: r.description,
    latitude: toNumber(r.latitude),
    longitude: toNumber(r.longitude),
    photo_url: r.photoUrl,
    time: r.observedAt,
    verification: r.status,
    area_id: r.areaId,
    area: areaNames(r.area),
  };
}

function serializePublicNews(n) {
  return {
    source: 'news',
    id: n.id,
    title: n.title,
    summary: n.summary,
    source_name: n.sourceName,
    url: n.url,
    time: n.publishedAt || n.createdAt,
    verification: n.status,
    area_id: n.areaId,
    area: areaNames(n.area),
    location_uncertain: n.locationUncertain,
  };
}

// For moderators and administrators: the AI result is shown as a suggestion only
function serializeNews(n) {
  return {
    id: n.id,
    title: n.title,
    summary: n.summary,
    source_name: n.sourceName,
    url: n.url,
    language: n.language,
    published_at: n.publishedAt,
    area_id: n.areaId,
    area: areaNames(n.area),
    location_uncertain: n.locationUncertain,
    ai_suggestion: { is_waterlogging: n.isWaterlogging, confidence: toNumber(n.nlpConfidence) },
    status: n.status,
    reviewed_at: n.reviewedAt ?? null,
    is_archived: n.isArchived,
    created_at: n.createdAt,
  };
}

function serializeLog(log) {
  return {
    id: log.id,
    action: log.action,
    target_type: log.targetType,
    target_id: log.targetId,
    note: log.note,
    created_at: log.createdAt,
  };
}

module.exports = {
  toNumber,
  serializeUser,
  serializeArea,
  serializeSubscription,
  serializeReport,
  serializePublicReport,
  serializePublicNews,
  serializeNews,
  serializeLog,
};