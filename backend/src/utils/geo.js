const EARTH_RADIUS_KM = 6371;
const toRad = (deg) => (deg * Math.PI) / 180;

// Straight-line distance between two points on the earth (haversine formula)
function distanceKm(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

// The closest area to a point, or null when every area is farther than maxKm.
// Areas without coordinates are skipped.
function nearestArea(areas, lat, lng, maxKm = 15) {
  let best = null;
  let bestKm = Infinity;
  for (const area of areas) {
    if (area.latitude == null || area.longitude == null) continue;
    const km = distanceKm(lat, lng, Number(area.latitude), Number(area.longitude));
    if (km < bestKm) {
      best = area;
      bestKm = km;
    }
  }
  return best && bestKm <= maxKm ? best : null;
}

module.exports = { distanceKm, nearestArea };