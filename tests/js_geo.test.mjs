import assert from "node:assert/strict";
import test from "node:test";

import {
  calculateDistanceKm,
  encodeGeohash,
  formatDistanceLabel,
  getCachedLocation,
  getGeohashNeighbors,
  getSearchGeohashes,
  hasMovedSignificantly,
  prepareNearbyDeckCards,
  refreshLocationOnOpenOrMovement,
  sanitizeCoordinates,
  saveCachedLocation,
  truncateCoordinate,
} from "../js/index.js";

test("truncateCoordinate rounds to 3 decimal places (~110m precision)", () => {
  assert.equal(truncateCoordinate(20.2964912, 3), 20.296);
  assert.equal(truncateCoordinate(85.8245123, 3), 85.825);
  assert.equal(truncateCoordinate(-0.0001, 3), 0);
  const sanitized = sanitizeCoordinates(20.2964912, 85.8245123);
  assert.deepEqual(sanitized, { lat: 20.296, lng: 85.825 });
});

test("encodeGeohash & getSearchGeohashes match standard geohash and 8 neighbors", () => {
  assert.equal(encodeGeohash(57.64911, 10.40744, 5), "u4pru");
  const center = encodeGeohash(20.296, 85.825, 5);
  assert.equal(center.length, 5);
  const neighbors = getGeohashNeighbors(center);
  assert.equal(neighbors.length, 8);
  assert.equal(neighbors.includes(center), false);
  const searchCells = getSearchGeohashes(center);
  assert.equal(searchCells.length, 9);
  assert.equal(searchCells[0], center);
});

test("calculateDistanceKm computes fast Equirectangular distance accurately", () => {
  assert.equal(calculateDistanceKm(20.296, 85.825, 20.296, 85.825), 0);

  const shortDist = calculateDistanceKm(20.296, 85.825, 20.299, 85.828);
  assert.ok(shortDist > 0.3 && shortDist < 0.7, `Unexpected shortDist=${shortDist}`);

  const midDist = calculateDistanceKm(20.296, 85.825, 20.332, 85.818);
  assert.ok(midDist > 3.8 && midDist < 4.4, `Unexpected midDist=${midDist}`);
});

test("formatDistanceLabel clamps <1 km and rounds >=1 km safely", () => {
  assert.equal(formatDistanceLabel(0.0), "Less than 1 km away");
  assert.equal(formatDistanceLabel(0.45), "Less than 1 km away");
  assert.equal(formatDistanceLabel(0.99), "Less than 1 km away");
  assert.equal(formatDistanceLabel(1.0), "1 km away");
  assert.equal(formatDistanceLabel(3.6), "4 km away");
  assert.equal(formatDistanceLabel(null), "");
});

test("prepareNearbyDeckCards strips raw lat/lng/geohash and sorts closest-first", () => {
  const current = { lat: 20.296, lng: 85.825 };
  const cards = prepareNearbyDeckCards(
    [
      { id: "far", name: "Far", lat: 20.332, lng: 85.818, geohash: "abcde" },
      { id: "near", name: "Near", lat: 20.299, lng: 85.828, geohash: "abcdf" },
      { id: "too_far", name: "TooFar", lat: 20.6, lng: 86.1, geohash: "abcdg" },
    ],
    current,
    10
  );

  assert.equal(cards.length, 2);
  assert.equal(cards[0].id, "near");
  assert.equal(cards[0].distanceLabel, "Less than 1 km away");
  assert.equal(cards[1].id, "far");
  assert.equal(cards[1].distanceLabel, "4 km away");
  assert.equal("lat" in cards[0], false);
  assert.equal("lng" in cards[0], false);
  assert.equal("geohash" in cards[0], false);
});

test("locationService caches truncated coords and skips sync when movement <= 1 km", async () => {
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, v),
    },
  };

  let watchCalled = false;
  let fetchedUrls = [];
  const mockGeolocation = {
    getCurrentPosition: (success, _err, opts) => {
      assert.equal(opts.enableHighAccuracy, false);
      success({ coords: { latitude: 20.2964, longitude: 85.8251 } });
    },
    watchPosition: () => {
      watchCalled = true;
    },
  };
  Object.defineProperty(globalThis, "navigator", {
    value: { geolocation: mockGeolocation },
    configurable: true,
  });
  globalThis.fetch = async (url, init) => {
    fetchedUrls.push({ url, init });
    const body = JSON.parse(init.body);
    return {
      ok: true,
      json: async () => ({
        id: "user_maya",
        lat: body.lat,
        lng: body.lng,
        geohash: encodeGeohash(body.lat, body.lng, 5),
        city: "Bhubaneswar",
      }),
    };
  };

  saveCachedLocation({
    lat: 20.296,
    lng: 85.825,
    syncedAt: 1700000000000,
    city: "Bhubaneswar",
  });

  const cached = getCachedLocation();
  assert.equal(cached.lat, 20.296);
  assert.equal(cached.lng, 85.825);
  assert.equal(
    hasMovedSignificantly(cached, { lat: 20.297, lng: 85.825 }, 1.0),
    false
  );
  assert.equal(
    hasMovedSignificantly(cached, { lat: 20.312, lng: 85.825 }, 1.0),
    true
  );

  const res1 = await refreshLocationOnOpenOrMovement({ userId: "user_maya" });
  assert.equal(res1.updated, false);
  assert.equal(fetchedUrls.length, 0);
  assert.equal(watchCalled, false);

  mockGeolocation.getCurrentPosition = (success) => {
    success({ coords: { latitude: 20.32049, longitude: 85.84012 } });
  };
  const res2 = await refreshLocationOnOpenOrMovement({ userId: "user_maya" });
  assert.equal(res2.updated, true);
  assert.equal(fetchedUrls.length, 1);
  assert.equal(res2.location.lat, 20.32);
  assert.equal(res2.location.lng, 85.84);
});
