/**
 * Ultra-fast client-side distance calculation & privacy-safe UI formatting.
 * Zero network or server overhead.
 */

const EARTH_RADIUS_KM = 6371;
const DEG_TO_RAD = Math.PI / 180;

/**
 * Calculate great-circle distance in kilometers using the fast
 * Equirectangular approximation (accurate to <0.1% at city/regional scales).
 */
export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) {
    return null;
  }
  const nLat1 = Number(lat1);
  const nLon1 = Number(lon1);
  const nLat2 = Number(lat2);
  const nLon2 = Number(lon2);

  if (
    !Number.isFinite(nLat1) ||
    !Number.isFinite(nLon1) ||
    !Number.isFinite(nLat2) ||
    !Number.isFinite(nLon2)
  ) {
    return null;
  }

  const phi1 = nLat1 * DEG_TO_RAD;
  const phi2 = nLat2 * DEG_TO_RAD;
  const deltaLambda = (nLon2 - nLon1) * DEG_TO_RAD;

  const x = deltaLambda * Math.cos((phi1 + phi2) / 2);
  const y = phi2 - phi1;

  return Math.sqrt(x * x + y * y) * EARTH_RADIUS_KM;
}

/**
 * Format distance safely for UI display without exposing sub-kilometer precision
 * or raw coordinates.
 */
export function formatDistanceLabel(distanceKm) {
  if (distanceKm == null || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return "";
  }
  if (distanceKm < 1) {
    return "Less than 1 km away";
  }
  const rounded = Math.round(distanceKm);
  return `${rounded} km away`;
}
