import assert from "node:assert/strict";
import test from "node:test";

import {
  LocationService,
  calculateDistanceKm,
  createCapacitorLocationProvider,
  createMemoryCacheStorage,
  encodeGeohash,
  formatDistanceLabel,
  getGeohashNeighbors,
  getSearchPrefixesForRadius,
  prepareNearbyDeckCards,
  sanitizeCoordinates,
  truncateCoordinate,
} from "../dist/index.js";

test("truncateCoordinate rounds to 3 decimal places (~110m precision)", () => {
  assert.equal(truncateCoordinate(20.2964912, 3), 20.296);
  assert.equal(truncateCoordinate(85.8245123, 3), 85.825);
  assert.equal(truncateCoordinate(-0.0001, 3), 0);
  assert.deepEqual(sanitizeCoordinates(20.2964912, 85.8245123), {
    lat: 20.296,
    lng: 85.825,
  });
});

test("encodeGeohash & getSearchPrefixesForRadius scale across the full world", () => {
  const hash = encodeGeohash(20.296, 85.825, 5);
  assert.equal(hash.length, 5);
  assert.equal(getGeohashNeighbors(hash).length, 8);

  // Local (<= 4 km): 5-char prefix + 8 neighbors
  const p5 = getSearchPrefixesForRadius(hash, 3);
  assert.equal(p5.mode, "prefix");
  assert.equal(p5.precision, 5);
  assert.equal(p5.prefixes.length, 9);

  // Metro (15 km): 4-char prefix + 8 neighbors
  const p4 = getSearchPrefixesForRadius(hash, 15);
  assert.equal(p4.mode, "prefix");
  assert.equal(p4.precision, 4);

  // Regional (100 km): 3-char prefix + 8 neighbors
  const p3 = getSearchPrefixesForRadius(hash, 100);
  assert.equal(p3.mode, "prefix");
  assert.equal(p3.precision, 3);

  // Continental (500 km): 2-char prefix + 8 neighbors
  const p2 = getSearchPrefixesForRadius(hash, 500);
  assert.equal(p2.mode, "prefix");
  assert.equal(p2.precision, 2);

  // Global ("world" / >= 5000 km)
  const world = getSearchPrefixesForRadius(hash, "world");
  assert.equal(world.mode, "global");
  assert.deepEqual(world.prefixes, []);

  const hugeKm = getSearchPrefixesForRadius(hash, 12000);
  assert.equal(hugeKm.mode, "global");
});

test("calculateDistanceKm computes accurate worldwide & antimeridian Haversine distances", () => {
  assert.equal(calculateDistanceKm(20.296, 85.825, 20.296, 85.825), 0);

  // Bhubaneswar to Mumbai (~1367 km)
  const indiaDist = calculateDistanceKm(20.296, 85.825, 19.076, 72.878);
  assert.ok(indiaDist > 1340 && indiaDist < 1400, `Unexpected indiaDist=${indiaDist}`);

  // London to New York (~5570 km)
  const transatlantic = calculateDistanceKm(51.507, -0.128, 40.713, -74.006);
  assert.ok(
    transatlantic > 5500 && transatlantic < 5650,
    `Unexpected transatlantic=${transatlantic}`
  );

  // Antimeridian crossing: Fiji (179.9E) to Samoa (-179.9W) ~ 22 km at equator
  const antimeridian = calculateDistanceKm(0, 179.9, 0, -179.9);
  assert.ok(antimeridian > 20 && antimeridian < 25, `Unexpected antimeridian=${antimeridian}`);
});

test("formatDistanceLabel clamps <1 km and rounds >=1 km safely", () => {
  assert.equal(formatDistanceLabel(0.45), "Less than 1 km away");
  assert.equal(formatDistanceLabel(0.99), "Less than 1 km away");
  assert.equal(formatDistanceLabel(1.0), "1 km away");
  assert.equal(formatDistanceLabel(3.6), "4 km away");
  assert.equal(formatDistanceLabel(7842.4), "7842 km away");
});

test("prepareNearbyDeckCards supports worldwide sorting and strips raw coordinates", () => {
  const current = { lat: 20.296, lng: 85.825 };
  const cards = prepareNearbyDeckCards(
    [
      { id: "london", name: "Liam", age: 27, lat: 51.507, lng: -0.128, geohash: "gcpvj" },
      { id: "mumbai", name: "Dev", age: 28, lat: 19.076, lng: 72.878, geohash: "te7u1" },
      { id: "local", name: "Aerin", age: 24, lat: 20.299, lng: 85.828, geohash: "tgq8k" },
    ],
    current,
    "world"
  );

  assert.equal(cards.length, 3);
  assert.equal(cards[0].id, "local");
  assert.equal(cards[0].distanceLabel, "Less than 1 km away");
  assert.equal(cards[1].id, "mumbai");
  assert.equal(cards[2].id, "london");
  assert.equal("lat" in cards[0], false);
  assert.equal("lng" in cards[0], false);
  assert.equal("geohash" in cards[0], false);
});

test("LocationService works with Android/Capacitor adapters and syncs only >1 km", async () => {
  let currentCoords = { latitude: 20.2964, longitude: 85.8251 };
  let syncCalls = 0;

  const capacitorProvider = createCapacitorLocationProvider({
    async getCurrentPosition(opts) {
      assert.equal(opts?.enableHighAccuracy, false);
      return { coords: currentCoords };
    },
  });

  const service = new LocationService({
    provider: capacitorProvider,
    storage: createMemoryCacheStorage(),
    syncTransport: {
      async syncLocation(userId, loc) {
        syncCalls += 1;
        return {
          id: userId,
          lat: loc.lat,
          lng: loc.lng,
          geohash: encodeGeohash(loc.lat, loc.lng, 5),
          city: "Bhubaneswar",
        };
      },
    },
  });

  // First open: no cache -> captures, truncates, syncs
  const first = await service.refreshOnOpenOrMovement({ userId: "user_maya" });
  assert.equal(first.updated, true);
  assert.equal(syncCalls, 1);
  assert.equal(first.location?.lat, 20.296);
  assert.equal(first.location?.lng, 85.825);

  // Small drift (<1 km): skips server sync
  currentCoords = { latitude: 20.297, longitude: 85.8252 };
  const second = await service.refreshOnOpenOrMovement({ userId: "user_maya" });
  assert.equal(second.updated, false);
  assert.equal(syncCalls, 1);

  // Movement >1 km: syncs truncated coords
  currentCoords = { latitude: 20.32049, longitude: 85.84012 };
  const third = await service.refreshOnOpenOrMovement({ userId: "user_maya" });
  assert.equal(third.updated, true);
  assert.equal(syncCalls, 2);
  assert.equal(third.location?.lat, 20.32);
  assert.equal(third.location?.lng, 85.84);
});
