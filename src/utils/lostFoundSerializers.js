const { toNumber } = require('./serializers');

const dateOnly = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const area = (a) => (a ? { id: a.id, name_en: a.nameEn, name_bn: a.nameBn } : null);

// Public view (FR-55): never includes the poster's identity, phone, address or GD details.
// owner / moderator views add GD details (FR-56). Only moderators also see who posted.
function serializeItem(item, { owner = false, moderator = false } = {}) {
  const out = {
    id: item.id,
    item_type: item.itemType,
    item_name: item.itemName,
    category: item.category,
    description: item.description,
    photo_url: item.photoUrl,
    event_date: dateOnly(item.eventDate),
    latitude: toNumber(item.latitude),
    longitude: toNumber(item.longitude),
    area: area(item.area),
    status: item.status,
    created_at: item.createdAt,
  };
  // The question is public so a claimant can answer it. The answer is never public.
  if (item.itemType === 'found' && item.verificationQuestion) out.verification_question = item.verificationQuestion;

  if (owner || moderator) {
    out.gd_number = item.gdNumber ?? null;
    out.gd_police_station = item.gdPoliceStation ?? null;
    out.gd_date = dateOnly(item.gdDate);
  }
  if (owner) out.is_owner = true;
  if (moderator) out.posted_by = item.user ? { id: item.user.id, full_name: item.user.fullName } : { id: item.userId };
  return out;
}

const person = (u) => ({ id: u.id, full_name: u.fullName });
// Contact details are shared only after a claim is approved (FR-49)
const contact = (u) => ({ full_name: u.fullName, phone: u.phone ?? null, email: u.email ?? null });

function serializeClaim(c, { showContact = false, poster = null } = {}) {
  const out = {
    id: c.id,
    item_id: c.itemId,
    status: c.status,
    proof_description: c.proofDescription,
    proof_photo_url: c.proofPhotoUrl ?? null,
    verification_answer: c.verificationAnswer ?? null,
    created_at: c.createdAt,
    reviewed_at: c.reviewedAt ?? null,
  };
  if (c.claimant) out.claimant = person(c.claimant);
  if (showContact && c.status === 'approved') {
    out.contact = {};
    if (c.claimant) out.contact.claimant = contact(c.claimant);
    if (poster) out.contact.poster = contact(poster);
  }
  return out;
}

module.exports = { serializeItem, serializeClaim, dateOnly };