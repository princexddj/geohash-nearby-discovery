/**
 * Privacy-first, full-world Base32 Geohash utilities.
 * - Coordinate truncation to 3 decimal places (~110m precision)
 * - 5-char Geohash encoding
 * - Adaptive prefix selection from <1 km up to global ("world") scale
 */

import type {
  Coordinates,
  DiscoveryRadius,
  GeohashBounds,
  GeohashDimensionsKm,
  NearbySearchPlan,
} from "./types.js";

const BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz";
const BITS = [16, 8, 4, 2, 1] as const;
const KM_PER_DEG_LAT = 111.32;
const DEG_TO_RAD = Math.PI / 180;
export const GLOBAL_RADIUS_THRESHOLD_KM = 5000;

export function truncateCoordinate(value: number, decimals = 3): number {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid coordinate value: ${value}`);
  }
  const factor = 10 ** decimals;
  const rounded = Math.round(num * factor) / factor;
  return rounded === 0 ? 0 : rounded;
}

export function sanitizeCoordinates(lat: number, lng: number): Coordinates {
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

export function encodeGeohash(lat: number, lng: number, precision = 5): string {
  if (precision < 1 || precision > 12) {
    throw new Error(`Geohash precision must be between 1 and 12, got ${precision}`);
  }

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
        ch |= BITS[bitIdx]!;
        lngMin = mid;
      } else {
        lngMax = mid;
      }
    } else {
      const mid = (latMin + latMax) / 2;
      if (lat >= mid) {
        ch |= BITS[bitIdx]!;
        latMin = mid;
      } else {
        latMax = mid;
      }
    }

    evenBit = !evenBit;
    if (bitIdx < 4) {
      bitIdx += 1;
    } else {
      geohash += BASE32[ch]!;
      bitIdx = 0;
      ch = 0;
    }
  }

  return geohash;
}

export function decodeGeohashBounds(geohash: string): GeohashBounds {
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

export function getGeohashDimensionsKm(geohash: string): GeohashDimensionsKm {
  const { latMin, latMax, lngMin, lngMax } = decodeGeohashBounds(geohash);
  const centerLat = (latMin + latMax) / 2;
  const heightKm = (latMax - latMin) * KM_PER_DEG_LAT;
  const widthKm = Math.max(
    0,
    (lngMax - lngMin) * KM_PER_DEG_LAT * Math.cos(centerLat * DEG_TO_RAD)
  );
  return {
    heightKm,
    widthKm,
    minSpanKm: Math.min(heightKm, widthKm),
  };
}

export function getGeohashNeighbors(geohash: string): string[] {
  const { latMin, latMax, lngMin, lngMax } = decodeGeohashBounds(geohash);
  const centerLat = (latMin + latMax) / 2;
  const centerLng = (lngMin + lngMax) / 2;
  const latStep = latMax - latMin;
  const lngStep = lngMax - lngMin;
  const precision = geohash.length;

  const neighbors: string[] = [];
  const seen = new Set<string>([geohash.toLowerCase()]);

  for (const dLat of [-1, 0, 1] as const) {
    for (const dLng of [-1, 0, 1] as const) {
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

/**
 * Build a zero-cost search plan for ANY discovery radius from <1 km to the full world.
 * Selects the finest geohash prefix (5 down to 1) whose 3x3 cell grid guarantees
 * coverage for `radiusKm` at the user's latitude, or switches to "global" mode
 * when continental/worldwide discovery is requested.
 */
export function getSearchPrefixesForRadius(
  geohash: string,
  radiusKm?: DiscoveryRadius | null
): NearbySearchPlan {
  const clean = geohash.trim().toLowerCase();
  if (!clean) {
    throw new Error("Geohash cannot be empty");
  }
  decodeGeohashBounds(clean);

  if (
    radiusKm === "world" ||
    radiusKm === "global" ||
    radiusKm === Infinity ||
    (typeof radiusKm === "number" && radiusKm >= GLOBAL_RADIUS_THRESHOLD_KM)
  ) {
    return {
      mode: "global",
      precision: 0,
      prefixes: [],
    };
  }

  const maxPrecision = Math.min(5, clean.length);
  if (radiusKm == null) {
    const prefix = clean.slice(0, maxPrecision);
    return {
      mode: "prefix",
      precision: maxPrecision,
      prefixes: [prefix, ...getGeohashNeighbors(prefix)],
    };
  }

  if (typeof radiusKm !== "number" || !Number.isFinite(radiusKm) || radiusKm <= 0) {
    throw new Error(`Invalid discovery radius: ${String(radiusKm)}`);
  }

  for (let precision = maxPrecision; precision >= 1; precision -= 1) {
    const candidate = clean.slice(0, precision);
    const { minSpanKm } = getGeohashDimensionsKm(candidate);
    if (minSpanKm >= radiusKm) {
      return {
        mode: "prefix",
        precision,
        prefixes: [candidate, ...getGeohashNeighbors(candidate)],
      };
    }
  }

  return {
    mode: "global",
    precision: 0,
    prefixes: [],
  };
}

export function getSearchGeohashes(
  geohash: string,
  radiusKm?: DiscoveryRadius | null
): string[] {
  return getSearchPrefixesForRadius(geohash, radiusKm).prefixes;
}
