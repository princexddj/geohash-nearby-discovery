# Geohash Nearby Discovery (TypeScript + Python, Full-World)

A lightweight, privacy-first, zero-server-cost location storage, global geohash discovery, and client-side distance calculation package written in **strict TypeScript** (designed for Web, Capacitor, and easy 1:1 porting to native Android Kotlin) with a matching **Python / FastAPI** backend.

## Architecture Rules

1. **Privacy-First Location Storage**
   - Captures coarse/battery-efficient location (`enableHighAccuracy: false`) only on app open/resume or significant movement (`> 1 km`), never continuous GPS polling.
   - Rounds/truncates `latitude` and `longitude` to 3 decimal places (~110m precision) before persistence to prevent triangulation.
   - Computes and stores a 5-character Base32 `geohash` alongside `lat` and `lng`.

2. **Zero-Cost Full-World Database Querying**
   - Zero paid geospatial APIs (no Google Distance Matrix) and zero backend trigonometric queries.
   - Automatically selects the optimal geohash prefix length (`5` down to `1`) based on the requested `max_distance_km` and the user's latitude, querying the cell prefix and its 8 adjacent neighbor cells (`geohash LIKE ?`).
   - Switches cleanly to `"global"` mode for worldwide discovery (`max_distance_km >= 5000` or `"world"` / `global=true`).

3. **Worldwide Client-Side Distance Calculation**
   - Computes exact great-circle distance locally on the client via Haversine (`calculateDistanceKm`) across the entire globe (0 km to 20,037 km, including antimeridian & poles) in microseconds with zero server overhead.
   - Caches the user's last known truncated coordinates behind a pluggable `LocationCacheStorage` interface (`localStorage`, Capacitor Preferences, or Android `SharedPreferences`).

4. **Android-Portable Adapter Architecture**
   - Pure math/geohash modules (`src/geohash.ts`, `src/distance.ts`) have zero browser dependencies.
   - Platform I/O is isolated behind `LocationProvider`, `LocationCacheStorage`, and `LocationSyncTransport` interfaces (`src/types.ts`, `src/adapters.ts`).
   - See [Android Porting Guide](docs/ANDROID_PORT_GUIDE.md) for Capacitor Android usage and 1:1 native Kotlin equivalents.

5. **Privacy-Safe UI Formatting**
   - `prepareNearbyDeckCards` strips raw `lat`, `lng`, and `geohash` fields from UI card models.
   - `formatDistanceLabel(km)` clamps distances `< 1 km` to `"Less than 1 km away"` and rounds larger distances to whole kilometers (e.g. `"4 km away"`, `"7842 km away"`).

## Structure

```text
geohash-nearby-discovery/
├── src/
│   ├── types.ts             # Platform-agnostic types & Android-portable adapter interfaces
│   ├── geohash.ts           # 3-decimal truncation, 5-char geohash, full-world prefix planner
│   ├── distance.ts          # Global Haversine & Equirectangular distance + privacy formatter
│   ├── adapters.ts          # Web, Capacitor Android, memory cache, and fetch adapters
│   ├── locationService.ts   # Coarse capture on open/resume (>1 km movement), local cache
│   ├── discoveryService.ts  # Nearby/worldwide API client & raw-coordinate stripping
│   └── index.ts             # Public TypeScript barrel exports
├── python/
│   ├── geo.py               # Matching Python full-world geohash & sanitization helpers
│   ├── user_store.py        # SQLite store with indexed prefix matching + global mode
│   └── fastapi_router.py    # Drop-in FastAPI APIRouter
├── docs/
│   └── ANDROID_PORT_GUIDE.md
└── tests/
    ├── test_python_geo.py
    └── ts_geo.test.mjs
```

## Running Typecheck, Build & Tests

```bash
npm run typecheck
npm test
python -m unittest tests.test_python_geo -v
```
