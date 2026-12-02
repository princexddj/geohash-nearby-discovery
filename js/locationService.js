import { calculateDistanceKm } from "./distance.js";
import { encodeGeohash, sanitizeCoordinates } from "./geohash.js";

const LOCATION_CACHE_KEY = "geohash_nearby_cached_location_v1";
const SIGNIFICANT_MOVEMENT_KM = 1.0;

export function getCachedLocation(storageKey = LOCATION_CACHE_KEY) {
  if (typeof window === "undefined" || !window.localStorage) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.lat !== "number" || typeof parsed?.lng !== "number") {
      return null;
    }
    const { lat, lng } = sanitizeCoordinates(parsed.lat, parsed.lng);
    const geohash = parsed.geohash || encodeGeohash(lat, lng, 5);
    return {
      lat,
      lng,
      geohash,
      city: parsed.city || "",
      updatedAt: parsed.updatedAt || null,
      syncedAt: parsed.syncedAt || null,
      source: parsed.source || "cache",
    };
  } catch {
    return null;
  }
}

export function saveCachedLocation(location, storageKey = LOCATION_CACHE_KEY) {
  const { lat, lng } = sanitizeCoordinates(location.lat, location.lng);
  const record = {
    lat,
    lng,
    geohash: encodeGeohash(lat, lng, 5),
    city: location.city ?? "",
    updatedAt: location.updatedAt ?? Date.now(),
    syncedAt: location.syncedAt ?? null,
    source: location.source ?? "device",
  };

  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(record));
    } catch {
      // Ignore storage quota errors
    }
  }
  return record;
}

export function hasMovedSignificantly(
  prevLocation,
  nextLocation,
  thresholdKm = SIGNIFICANT_MOVEMENT_KM
) {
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

export function captureCoarseLocation({ timeoutMs = 10000, maximumAgeMs = 300000 } = {}) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Geolocation API is unavailable"));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        try {
          const { lat, lng } = sanitizeCoordinates(
            position.coords.latitude,
            position.coords.longitude
          );
          resolve({
            lat,
            lng,
            geohash: encodeGeohash(lat, lng, 5),
            updatedAt: Date.now(),
            source: "device",
          });
        } catch (err) {
          reject(err);
        }
      },
      (err) => {
        reject(new Error(err?.message || "Unable to acquire coarse location"));
      },
      {
        enableHighAccuracy: false,
        maximumAge: maximumAgeMs,
        timeout: timeoutMs,
      }
    );
  });
}

export async function syncLocationToServer(userId, location, apiBase = "/api/users") {
  if (!userId || !location) return null;
  const { lat, lng } = sanitizeCoordinates(location.lat, location.lng);

  const response = await fetch(`${apiBase}/${encodeURIComponent(userId)}/location`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      lat,
      lng,
      city: location.city || undefined,
    }),
  });

  if (!response.ok) {
    throw new Error(`Location sync failed (${response.status})`);
  }
  return response.json();
}

export async function refreshLocationOnOpenOrMovement({
  userId,
  thresholdKm = SIGNIFICANT_MOVEMENT_KM,
  syncServer = true,
  apiBase = "/api/users",
  fallbackLocation = null,
} = {}) {
  const cached = getCachedLocation();

  try {
    const fresh = await captureCoarseLocation();
    const moved = hasMovedSignificantly(cached, fresh, thresholdKm);

    if (!moved && cached?.syncedAt) {
      return { location: cached, updated: false };
    }

    const nextCity = moved ? "" : cached?.city || "";
    let saved = saveCachedLocation({
      ...fresh,
      city: nextCity,
      syncedAt: cached?.syncedAt || null,
    });

    if (syncServer && userId) {
      try {
        const serverRecord = await syncLocationToServer(userId, saved, apiBase);
        saved = saveCachedLocation({
          ...saved,
          lat: serverRecord.lat,
          lng: serverRecord.lng,
          geohash: serverRecord.geohash,
          city: serverRecord.city || saved.city,
          syncedAt: Date.now(),
        });
      } catch {
        // Keep local cache even if offline
      }
    }

    return { location: saved, updated: true };
  } catch {
    if (cached) {
      return { location: cached, updated: false };
    }
    if (fallbackLocation) {
      return { location: saveCachedLocation(fallbackLocation), updated: false };
    }
    return { location: null, updated: false };
  }
}
