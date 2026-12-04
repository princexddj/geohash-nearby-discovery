/**
 * Full-world client-side distance calculation & privacy-safe UI formatting.
 * Uses Haversine for worldwide accuracy (0 km to 20,037 km including antimeridian & poles),
 * executing in microseconds with zero network or server overhead.
 */

const EARTH_RADIUS_KM = 6371.0088;
const DEG_TO_RAD = Math.PI / 180;

/**
 * Globally accurate Haversine distance in kilometers.
 * Safe across all latitudes, longitudes, poles, and the +/-180 deg antimeridian.
 */
export function calculateDistanceKm(
  lat1: number | null | undefined,
  lon1: number | null | undefined,
  lat2: number | null | undefined,
  lon2: number | null | undefined
): number | null {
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
  const deltaPhi = (nLat2 - nLat1) * DEG_TO_RAD;
  const deltaLambda = (nLon2 - nLon1) * DEG_TO_RAD;

  const sinHalfPhi = Math.sin(deltaPhi / 2);
  const sinHalfLambda = Math.sin(deltaLambda / 2);

  const a =
    sinHalfPhi * sinHalfPhi +
    Math.cos(phi1) * Math.cos(phi2) * sinHalfLambda * sinHalfLambda;

  const clampedA = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));
  return EARTH_RADIUS_KM * c;
}

/**
 * Optional ultra-light Equirectangular approximation for short regional hops (< 200 km).
 */
export function calculateEquirectangularDistanceKm(
  lat1: number | null | undefined,
  lon1: number | null | undefined,
  lat2: number | null | undefined,
  lon2: number | null | undefined
): number | null {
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
export function formatDistanceLabel(distanceKm: number | null | undefined): string {
  if (distanceKm == null || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return "";
  }
  if (distanceKm < 1) {
    return "Less than 1 km away";
  }
  const rounded = Math.round(distanceKm);
  return `${rounded} km away`;
}
