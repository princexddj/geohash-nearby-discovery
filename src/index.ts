export * from "./types.js";

export {
  GLOBAL_RADIUS_THRESHOLD_KM,
  decodeGeohashBounds,
  encodeGeohash,
  getGeohashDimensionsKm,
  getGeohashNeighbors,
  getSearchGeohashes,
  getSearchPrefixesForRadius,
  sanitizeCoordinates,
  truncateCoordinate,
} from "./geohash.js";

export {
  calculateDistanceKm,
  calculateEquirectangularDistanceKm,
  formatDistanceLabel,
} from "./distance.js";

export {
  createCapacitorLocationProvider,
  createFetchSyncTransport,
  createMemoryCacheStorage,
  createWebCacheStorage,
  createWebLocationProvider,
} from "./adapters.js";
export type { CapacitorGeolocationLike } from "./adapters.js";

export {
  DEFAULT_LOCATION_CACHE_KEY,
  DEFAULT_SIGNIFICANT_MOVEMENT_KM,
  LocationService,
  hasMovedSignificantly,
} from "./locationService.js";
export type { LocationServiceOptions } from "./locationService.js";

export {
  fetchNearbyProfiles,
  prepareNearbyDeckCards,
} from "./discoveryService.js";
export type { FetchNearbyOptions } from "./discoveryService.js";
