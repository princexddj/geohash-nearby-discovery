/**
 * Platform-agnostic privacy-first LocationService.
 * Captures coarse location on app open/resume only, truncates coordinates to
 * 3 decimal places (~110m), computes 5-char geohash, caches locally, and syncs
 * only when movement exceeds 1 km.
 */

import {
  createFetchSyncTransport,
  createWebCacheStorage,
  createWebLocationProvider,
} from "./adapters.js";
import { calculateDistanceKm } from "./distance.js";
import { encodeGeohash, sanitizeCoordinates } from "./geohash.js";
import type {
  Coordinates,
  LocationCacheStorage,
  LocationProvider,
  LocationSyncTransport,
  StoredLocation,
} from "./types.js";

export const DEFAULT_LOCATION_CACHE_KEY = "geohash_nearby_cached_location_v1";
export const DEFAULT_SIGNIFICANT_MOVEMENT_KM = 1.0;

export interface LocationServiceOptions {
  provider?: LocationProvider;
  storage?: LocationCacheStorage;
  syncTransport?: LocationSyncTransport;
  cacheKey?: string;
  movementThresholdKm?: number;
  fallbackLocation?: Coordinates & { city?: string };
}

export class LocationService {
  private readonly provider: LocationProvider;
  private readonly storage: LocationCacheStorage;
  private readonly syncTransport: LocationSyncTransport;
  private readonly cacheKey: string;
  private readonly movementThresholdKm: number;
  private readonly fallbackLocation: (Coordinates & { city?: string }) | null;

  constructor(options: LocationServiceOptions = {}) {
    this.provider = options.provider ?? createWebLocationProvider();
    this.storage = options.storage ?? createWebCacheStorage();
    this.syncTransport = options.syncTransport ?? createFetchSyncTransport();
    this.cacheKey = options.cacheKey ?? DEFAULT_LOCATION_CACHE_KEY;
    this.movementThresholdKm =
      options.movementThresholdKm ?? DEFAULT_SIGNIFICANT_MOVEMENT_KM;
    this.fallbackLocation = options.fallbackLocation ?? null;
  }

  getCachedLocation(): StoredLocation | null {
    try {
      const raw = this.storage.getItem(this.cacheKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<StoredLocation>;
      if (typeof parsed.lat !== "number" || typeof parsed.lng !== "number") {
        return null;
      }
      const { lat, lng } = sanitizeCoordinates(parsed.lat, parsed.lng);
      const geohash = parsed.geohash || encodeGeohash(lat, lng, 5);
      return {
        lat,
        lng,
        geohash,
        city: parsed.city ?? "",
        updatedAt: parsed.updatedAt ?? null,
        syncedAt: parsed.syncedAt ?? null,
        source: parsed.source ?? "cache",
      };
    } catch {
      return null;
    }
  }

  saveCachedLocation(
    location: Coordinates & {
      geohash?: string;
      city?: string;
      updatedAt?: number | null;
      syncedAt?: number | null;
      source?: StoredLocation["source"];
    }
  ): StoredLocation {
    const { lat, lng } = sanitizeCoordinates(location.lat, location.lng);
    const record: StoredLocation = {
      lat,
      lng,
      geohash: encodeGeohash(lat, lng, 5),
      city: location.city ?? "",
      updatedAt: location.updatedAt ?? Date.now(),
      syncedAt: location.syncedAt ?? null,
      source: location.source ?? "device",
    };
    this.storage.setItem(this.cacheKey, JSON.stringify(record));
    return record;
  }

  hasMovedSignificantly(
    prevLocation: Coordinates | null | undefined,
    nextLocation: Coordinates,
    thresholdKm = this.movementThresholdKm
  ): boolean {
    if (!prevLocation || prevLocation.lat == null || prevLocation.lng == null) {
      return true;
    }
    const movedKm = calculateDistanceKm(
      prevLocation.lat,
      prevLocation.lng,
      nextLocation.lat,
      nextLocation.lng
    );
    return movedKm == null || movedKm > thresholdKm;
  }

  async captureCoarseLocation(options?: {
    timeoutMs?: number;
    maximumAgeMs?: number;
  }): Promise<StoredLocation> {
    const raw = await this.provider.getCoarsePosition(options);
    const { lat, lng } = sanitizeCoordinates(raw.lat, raw.lng);
    return {
      lat,
      lng,
      geohash: encodeGeohash(lat, lng, 5),
      city: "",
      updatedAt: Date.now(),
      syncedAt: null,
      source: "device",
    };
  }

  async refreshOnOpenOrMovement(options: {
    userId?: string;
    thresholdKm?: number;
    syncServer?: boolean;
  } = {}): Promise<{ location: StoredLocation | null; updated: boolean }> {
    const cached = this.getCachedLocation();
    const thresholdKm = options.thresholdKm ?? this.movementThresholdKm;
    const syncServer = options.syncServer ?? true;

    try {
      const fresh = await this.captureCoarseLocation();
      const moved = this.hasMovedSignificantly(cached, fresh, thresholdKm);

      if (!moved && cached?.syncedAt) {
        return { location: cached, updated: false };
      }

      const nextCity = moved ? "" : cached?.city ?? "";
      let saved = this.saveCachedLocation({
        ...fresh,
        city: nextCity,
        syncedAt: cached?.syncedAt ?? null,
      });

      if (syncServer && options.userId) {
        try {
          const serverRecord = await this.syncTransport.syncLocation(
            options.userId,
            saved
          );
          saved = this.saveCachedLocation({
            ...saved,
            lat: serverRecord.lat,
            lng: serverRecord.lng,
            geohash: serverRecord.geohash,
            city: serverRecord.city ?? saved.city ?? "",
            syncedAt: Date.now(),
          });
        } catch {
          // Keep local cache even if offline; next app open/movement retries sync
        }
      }

      return { location: saved, updated: true };
    } catch {
      if (cached) {
        return { location: cached, updated: false };
      }
      if (this.fallbackLocation) {
        return {
          location: this.saveCachedLocation({
            ...this.fallbackLocation,
            updatedAt: null,
            syncedAt: null,
            source: "fallback",
          }),
          updated: false,
        };
      }
      return { location: null, updated: false };
    }
  }
}

export function hasMovedSignificantly(
  prevLocation: Coordinates | null | undefined,
  nextLocation: Coordinates,
  thresholdKm = DEFAULT_SIGNIFICANT_MOVEMENT_KM
): boolean {
  return new LocationService().hasMovedSignificantly(
    prevLocation,
    nextLocation,
    thresholdKm
  );
}
