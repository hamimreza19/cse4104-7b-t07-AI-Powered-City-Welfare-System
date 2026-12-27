const { toNumber } = require('./serializers');

const MAX_KM = 15;

function distanceKm(lat1, lng1, lat2, lng2) {
  const rad = (d) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

// Returns the id of the closest area within 15 km of the point, or null
async function guessAreaId(prisma, lat, lng) {
  const areas = await prisma.area.findMany({ select: { id: true, latitude: true, longitude: true } });
  let best = null;
  for (const a of areas) {
    if (a.latitude == null || a.longitude == null) continue;
    const d = distanceKm(lat, lng, toNumber(a.latitude), toNumber(a.longitude));
    if (d <= MAX_KM && (!best || d < best.d)) best = { id: a.id, d };
  }
  return best ? best.id : null;
}

module.exports = { guessAreaId, distanceKm };