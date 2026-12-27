const { toNumber } = require('./serializers');

const STATUS_LABELS = {
  submitted: 'Submitted',
  under_review: 'Under review',
  forwarded: 'Forwarded to authority',
  in_progress: 'In progress',
  resolved: 'Resolved',
};

const area = (a) => (a ? { id: a.id, name_en: a.nameEn, name_bn: a.nameBn } : null);

function serializeUpdate(u) {
  return {
    id: u.id,
    status: u.newStatus,
    label: STATUS_LABELS[u.newStatus] || u.newStatus,
    note: u.note ?? null,
    proof_photo_url: u.proofPhotoUrl ?? null,
    created_at: u.createdAt,
  };
}

// Citizens see their own report and its status. AI output and spam flags are for moderators only.
function serializeCityReport(r, { moderator = false } = {}) {
  const out = {
    id: r.id,
    category: r.category,
    description: r.description,
    photo_url: r.photoUrl,
    latitude: toNumber(r.latitude),
    longitude: toNumber(r.longitude),
    status: r.status,
    status_label: STATUS_LABELS[r.status] || r.status,
    area: area(r.area),
    forwarded_to: r.forwardedTo ? { id: r.forwardedTo.id, name: r.forwardedTo.name } : null,
    created_at: r.createdAt,
  };
  if (r.updates) out.timeline = r.updates.map(serializeUpdate);
  if (moderator) {
    out.reporter = r.user ? { id: r.user.id, full_name: r.user.fullName } : { id: r.userId };
    out.is_spam = r.isSpam;
    // FR-26: these are suggestions. A moderator makes the final decision.
    out.ai_suggestion = {
      label: 'Suggested by AI',
      category: r.aiCategory ?? null,
      summary: r.aiSummary ?? null,
      severity: r.aiSeverity ?? null,
    };
  }
  return out;
}

module.exports = { serializeCityReport, serializeUpdate, STATUS_LABELS };