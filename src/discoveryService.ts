/**
 * Worldwide nearby discovery client & privacy-safe UI card preparation.
 */

import { calculateDistanceKm, formatDistanceLabel } from "./distance.js";
import type {
  Coordinates,
  DiscoveryRadius,
  NearbyApiResponse,
  NearbyUserRecord,
  SafeNearbyCard,
} from "./types.js";

export interface FetchNearbyOptions {
  userId?: string;
  geohash?: string;
  lat?: number;
  lng?: number;
  maxDistanceKm?: DiscoveryRadius;
  limit?: number;
  endpoint?: string;
}

export async function fetchNearbyProfiles({
  userId,
  geohash,
  lat,
  lng,
  maxDistanceKm,
  limit = 50,
  endpoint = "/api/users/nearby",
}: FetchNearbyOptions = {}): Promise<NearbyApiResponse> {
  const params = new URLSearchParams();
  if (userId) params.set("user_id", userId);
  if (geohash) params.set("geohash", geohash);
  if (geohash == null && lat != null && lng != null) {
    params.set("lat", String(lat));
    params.set("lng", String(lng));
  }
  if (maxDistanceKm === "world" || maxDistanceKm === "global" || maxDistanceKm === Infinity) {
    params.set("global", "true");
  } else if (typeof maxDistanceKm === "number") {
    params.set("max_distance_km", String(maxDistanceKm));
  }
  params.set("limit", String(limit));

  const res = await fetch(`${endpoint}?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Nearby discovery failed (${res.status})`);
  }
  return (await res.json()) as NearbyApiResponse;
}

/**
 * Compute exact worldwide client-side distances via Haversine,
 * optionally filter by radius (or keep all for "world"/"global"),
 * sort closest-first, and omit raw lat/lng/geohash from UI card models.
 */
export function prepareNearbyDeckCards(
  profiles: NearbyUserRecord[],
  currentLocation: Coordinates | null | undefined,
  maxDistanceKm: DiscoveryRadius | null = null
): SafeNearbyCard[] {
  if (!Array.isArray(profiles)) return [];

  const hasCurrentCoords =
    currentLocation != null &&
    typeof currentLocation.lat === "number" &&
    typeof currentLocation.lng === "number";

  const isGlobal =
    maxDistanceKm == null ||
    maxDistanceKm === "world" ||
    maxDistanceKm === "global" ||
    maxDistanceKm === Infinity;

  const cards: SafeNearbyCard[] = [];
  for (const profile of profiles) {
    const distanceKm = hasCurrentCoords
      ? calculateDistanceKm(
          currentLocation.lat,
          currentLocation.lng,
          profile.lat,
          profile.lng
        )
      : null;

    if (
      !isGlobal &&
      typeof maxDistanceKm === "number" &&
      distanceKm != null &&
      distanceKm > maxDistanceKm
    ) {
      continue;
    }

    const { lat: _lat, lng: _lng, geohash: _geohash, ...safeProfile } = profile;
    cards.push({
      ...safeProfile,
      distanceKm,
      distanceLabel: formatDistanceLabel(distanceKm),
    });
  }

  cards.sort((a, b) => {
    if (a.distanceKm == null && b.distanceKm == null) return 0;
    if (a.distanceKm == null) return 1;
    if (b.distanceKm == null) return -1;
    return a.distanceKm - b.distanceKm;
  });

  return cards;
}
