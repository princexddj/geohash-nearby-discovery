/**
 * Platform-agnostic types and adapter contracts.
 * Designed for TypeScript/Capacitor apps and direct 1:1 porting to Android (Kotlin).
 */

export interface Coordinates {
  lat: number;
  lng: number;
}

export type LocationSource = "device" | "cache" | "fallback";

export interface StoredLocation extends Coordinates {
  geohash: string;
  city?: string;
  updatedAt: number | null;
  syncedAt: number | null;
  source: LocationSource;
}

export type DiscoveryRadius = number | "world" | "global";

export interface GeohashBounds {
  latMin: number;
  latMax: number;
  lngMin: number;
  lngMax: number;
}

export interface GeohashDimensionsKm {
  heightKm: number;
  widthKm: number;
  minSpanKm: number;
}

export interface NearbySearchPlan {
  mode: "prefix" | "global";
  precision: number;
  prefixes: string[];
}

/**
 * Coarse location provider abstraction.
 * Implement with Web Geolocation, @capacitor/geolocation, or Android FusedLocationProviderClient.
 */
export interface LocationProvider {
  getCoarsePosition(options?: {
    timeoutMs?: number;
    maximumAgeMs?: number;
  }): Promise<Coordinates>;
}

/**
 * Synchronous or key-value cache storage abstraction.
 * Implement with localStorage, @capacitor/preferences, or Android SharedPreferences.
 */
export interface LocationCacheStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface SyncedLocationResponse extends Coordinates {
  id: string;
  geohash: string;
  city?: string;
  updated_at?: number;
}

/**
 * Backend sync transport abstraction (REST fetch, Retrofit/OkHttp on Android, etc.).
 */
export interface LocationSyncTransport {
  syncLocation(
    userId: string,
    location: Pick<StoredLocation, "lat" | "lng" | "city">
  ): Promise<SyncedLocationResponse>;
}

export interface NearbyUserRecord {
  id: string;
  name: string;
  age: number;
  city?: string;
  bio?: string;
  avatar?: string;
  photos?: string[];
  looking_for?: string[];
  interests?: string[];
  is_verified?: boolean;
  lat?: number | null;
  lng?: number | null;
  geohash?: string | null;
  max_distance_km?: number;
  incognito?: boolean;
  updated_at?: number;
}

export type SafeNearbyCard = Omit<NearbyUserRecord, "lat" | "lng" | "geohash"> & {
  distanceKm: number | null;
  distanceLabel: string;
};

export interface NearbyApiResponse {
  geohash: string;
  mode: "prefix" | "global";
  precision: number;
  search_prefixes: string[];
  count: number;
  profiles: NearbyUserRecord[];
}
