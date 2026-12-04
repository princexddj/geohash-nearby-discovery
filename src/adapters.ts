/**
 * Pluggable platform adapters for Web, Capacitor Android, and unit tests.
 * Replace these with native Android SharedPreferences / FusedLocationProviderClient
 * implementations when porting to Kotlin.
 */

import type {
  Coordinates,
  LocationCacheStorage,
  LocationProvider,
  LocationSyncTransport,
  StoredLocation,
  SyncedLocationResponse,
} from "./types.js";
import { sanitizeCoordinates } from "./geohash.js";

export interface CapacitorGeolocationLike {
  getCurrentPosition(options?: {
    enableHighAccuracy?: boolean;
    timeout?: number;
    maximumAge?: number;
  }): Promise<{ coords: { latitude: number; longitude: number } }>;
}

export function createWebLocationProvider(): LocationProvider {
  return {
    getCoarsePosition({ timeoutMs = 10000, maximumAgeMs = 300000 } = {}): Promise<Coordinates> {
      return new Promise((resolve, reject) => {
        if (typeof navigator === "undefined" || !navigator.geolocation) {
          reject(new Error("Geolocation API is unavailable"));
          return;
        }

        navigator.geolocation.getCurrentPosition(
          (position) => {
            resolve({
              lat: position.coords.latitude,
              lng: position.coords.longitude,
            });
          },
          (err) => {
            reject(new Error(err?.message || "Unable to acquire coarse location"));
          },
          {
            enableHighAccuracy: false, // Coarse cell/Wi-Fi only, no continuous GPS
            maximumAge: maximumAgeMs,
            timeout: timeoutMs,
          }
        );
      });
    },
  };
}

/**
 * Adapter that works with Capacitor's `@capacitor/geolocation` on Android/iOS,
 * automatically falling back to Web Geolocation if the plugin isn't injected.
 */
export function createCapacitorLocationProvider(
  capacitorGeolocation?: CapacitorGeolocationLike
): LocationProvider {
  const webFallback = createWebLocationProvider();

  return {
    async getCoarsePosition(options = {}): Promise<Coordinates> {
      const timeout = options.timeoutMs ?? 10000;
      const maximumAge = options.maximumAgeMs ?? 300000;

      if (capacitorGeolocation) {
        const pos = await capacitorGeolocation.getCurrentPosition({
          enableHighAccuracy: false,
          timeout,
          maximumAge,
        });
        return {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
      }

      return webFallback.getCoarsePosition(options);
    },
  };
}

export function createWebCacheStorage(): LocationCacheStorage {
  return {
    getItem(key: string): string | null {
      if (typeof window === "undefined" || !window.localStorage) {
        return null;
      }
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key: string, value: string): void {
      if (typeof window === "undefined" || !window.localStorage) {
        return;
      }
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Ignore storage quota errors
      }
    },
  };
}

export function createMemoryCacheStorage(): LocationCacheStorage {
  const store = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
  };
}

export function createFetchSyncTransport(apiBase = "/api/users"): LocationSyncTransport {
  return {
    async syncLocation(
      userId: string,
      location: Pick<StoredLocation, "lat" | "lng" | "city">
    ): Promise<SyncedLocationResponse> {
      const { lat, lng } = sanitizeCoordinates(location.lat, location.lng);
      const body: Record<string, unknown> = { lat, lng };
      if (location.city) {
        body.city = location.city;
      }

      const response = await fetch(`${apiBase}/${encodeURIComponent(userId)}/location`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        throw new Error(`Location sync failed (${response.status})`);
      }

      return (await response.json()) as SyncedLocationResponse;
    },
  };
}
