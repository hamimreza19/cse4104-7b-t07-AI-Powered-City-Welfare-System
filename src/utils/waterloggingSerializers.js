const { toNumber } = require('./serializers');

const areaNames = (area) => (area ? { name_en: area.nameEn, name_bn: area.nameBn } : null);

function serializeReport(report) {
  return {
    source: 'citizen',
    id: report.id,
    label: report.status === 'verified' ? 'Verified citizen report' : 'Unverified citizen report',
    area_id: report.areaId,
    area: areaNames(report.area),
    description: report.description,
    latitude: toNumber(report.latitude),
    longitude: toNumber(report.longitude),
    photo_url: report.photoUrl,
    observed_at: report.observedAt,
    status: report.status,
    reviewed_at: report.reviewedAt ?? null,
    merged_into: report.mergedIntoId ?? null,
    is_archived: report.isArchived,
    created_at: report.createdAt,
  };
}

function serializeMarker(report) {
  return {
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates: [toNumber(report.longitude), toNumber(report.latitude)],
    },
    properties: {
      source: 'citizen',
      id: report.id,
      status: report.status,
      label: report.status === 'verified' ? 'Verified by moderator' : 'Unverified citizen report',
      description: report.description,
      observed_at: report.observedAt,
    },
  };
}

module.exports = { serializeReport, serializeMarker };
