/**
 * Client-side privacy-first geospatial helpers:
 * - Coordinate truncation to 3 decimal places (~110m precision)
 * - Standard Base32 5-char Geohash encoding & neighbor calculation
 */

const BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz";
const BITS = [16, 8, 4, 2, 1];

export function truncateCoordinate(value, decimals = 3) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid coordinate value: ${value}`);
  }
  const factor = 10 ** decimals;
  const rounded = Math.round(num * factor) / factor;
  return rounded === 0 ? 0 : rounded;
}

export function sanitizeCoordinates(lat, lng) {
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || latNum < -90 || latNum > 90) {
    throw new Error(`Latitude out of range [-90, 90]: ${lat}`);
  }
  if (!Number.isFinite(lngNum) || lngNum < -180 || lngNum > 180) {
    throw new Error(`Longitude out of range [-180, 180]: ${lng}`);
  }
  return {
    lat: truncateCoordinate(latNum, 3),
    lng: truncateCoordinate(lngNum, 3),
  };
}

export function encodeGeohash(lat, lng, precision = 5) {
  let latMin = -90.0;
  let latMax = 90.0;
  let lngMin = -180.0;
  let lngMax = 180.0;

  let geohash = "";
  let bitIdx = 0;
  let ch = 0;
  let evenBit = true;

  while (geohash.length < precision) {
    if (evenBit) {
      const mid = (lngMin + lngMax) / 2;
      if (lng >= mid) {
        ch |= BITS[bitIdx];
        lngMin = mid;
      } else {
        lngMax = mid;
      }
    } else {
      const mid = (latMin + latMax) / 2;
      if (lat >= mid) {
        ch |= BITS[bitIdx];
        latMin = mid;
      } else {
        latMax = mid;
      }
    }

    evenBit = !evenBit;
    if (bitIdx < 4) {
      bitIdx += 1;
    } else {
      geohash += BASE32[ch];
      bitIdx = 0;
      ch = 0;
    }
  }

  return geohash;
}

export function decodeGeohashBounds(geohash) {
  if (!geohash || typeof geohash !== "string") {
    throw new Error("Geohash must be a non-empty string");
  }

  let latMin = -90.0;
  let latMax = 90.0;
  let lngMin = -180.0;
  let lngMax = 180.0;
  let evenBit = true;

  for (const char of geohash.toLowerCase()) {
    const idx = BASE32.indexOf(char);
    if (idx === -1) {
      throw new Error(`Invalid geohash character: ${char}`);
    }
    for (const mask of BITS) {
      if (evenBit) {
        const mid = (lngMin + lngMax) / 2;
        if (idx & mask) {
          lngMin = mid;
        } else {
          lngMax = mid;
        }
      } else {
        const mid = (latMin + latMax) / 2;
        if (idx & mask) {
          latMin = mid;
        } else {
          latMax = mid;
        }
      }
      evenBit = !evenBit;
    }
  }

  return { latMin, latMax, lngMin, lngMax };
}

export function getGeohashNeighbors(geohash) {
  const { latMin, latMax, lngMin, lngMax } = decodeGeohashBounds(geohash);
  const centerLat = (latMin + latMax) / 2;
  const centerLng = (lngMin + lngMax) / 2;
  const latStep = latMax - latMin;
  const lngStep = lngMax - lngMin;
  const precision = geohash.length;

  const neighbors = [];
  const seen = new Set([geohash.toLowerCase()]);

  for (const dLat of [-1, 0, 1]) {
    for (const dLng of [-1, 0, 1]) {
      if (dLat === 0 && dLng === 0) continue;
      const nLat = centerLat + dLat * latStep;
      if (nLat < -90 || nLat > 90) continue;
      const nLng = ((((centerLng + dLng * lngStep + 180) % 360) + 360) % 360) - 180;
      const neighborHash = encodeGeohash(nLat, nLng, precision);
      if (!seen.has(neighborHash)) {
        seen.add(neighborHash);
        neighbors.push(neighborHash);
      }
    }
  }

  return neighbors;
}

export function getSearchGeohashes(geohash) {
  const clean = geohash.trim().toLowerCase();
  return [clean, ...getGeohashNeighbors(clean)];
}
