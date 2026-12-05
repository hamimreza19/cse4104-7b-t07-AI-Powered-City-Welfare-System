// Turns database rows (camelCase, Decimal) into API responses (snake_case, numbers).
// The API field names follow the API Design Document: full_name, name_en, area_id ...
const toNumber = (v) => (v === null || v === undefined ? null : Number(v));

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
  if (sub.area) out.area = { name_en: sub.area.nameEn, name_bn: sub.area.nameBn };
  return out;
}

module.exports = { toNumber, serializeUser, serializeArea, serializeSubscription };