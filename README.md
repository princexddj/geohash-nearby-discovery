# Geohash Nearby Discovery

A lightweight, fast, zero-server-cost location storage, geohash nearby querying, and client-side distance calculation module (Python + JavaScript).

## Architecture Rules

1. **Privacy-First Location Storage**
   - Captures coarse/battery-efficient location (`enableHighAccuracy: false`) only on app open or significant movement (`> 1 km`), never continuous GPS polling.
   - Rounds/truncates `latitude` and `longitude` to 3 decimal places (~110m precision) before persistence to prevent triangulation.
   - Computes and stores a 5-character Base32 `geohash` alongside `lat` and `lng`.

2. **Zero-Cost Database Querying**
   - Zero paid geospatial APIs (no Google Distance Matrix) and zero backend trigonometric queries.
   - Filters nearby users via simple indexed string-prefix matching (`geohash LIKE ?`) across the user's current geohash cell and its 8 neighboring cells.

3. **Client-Side Distance Calculation**
   - Executes `calculateDistanceKm(lat1, lon1, lat2, lon2)` locally on the client using the fast Equirectangular approximation.
   - Caches the user's last known truncated coordinates in `localStorage` so distances render immediately on launch.

4. **Privacy-Safe UI Formatting**
   - Strips raw `lat`, `lng`, and `geohash` fields from UI card models (`prepareNearbyDeckCards`).
   - `formatDistanceLabel(km)` clamps distances `< 1 km` to `"Less than 1 km away"` and rounds larger distances to whole kilometers (e.g. `"4 km away"`).

## Structure

```text
geohash-nearby-discovery/
├── python/
│   ├── geo.py              # 3-decimal truncation, Base32 geohash, 8-neighbor lookup
│   ├── user_store.py       # SQLite store with indexed geohash prefix queries
│   └── fastapi_router.py   # Drop-in FastAPI APIRouter
├── js/
│   ├── geohash.js          # Client coordinate truncation & Base32 geohash helpers
│   ├── distance.js         # Fast Equirectangular calculateDistanceKm & formatDistanceLabel
│   ├── locationService.js  # Coarse capture (>1 km movement), localStorage cache
│   ├── discoveryService.js # Nearby API client & raw-coordinate stripping
│   └── index.js            # ESM entry point
└── tests/
    ├── test_python_geo.py
    └── js_geo.test.mjs
```

## Quick Start

### Python / FastAPI
```python
from fastapi import FastAPI
from python.user_store import UserStore
from python.fastapi_router import create_nearby_router

app = FastAPI()
store = UserStore("data/users.db")
app.include_router(create_nearby_router(store))
```

### JavaScript / React
```js
import {
  calculateDistanceKm,
  formatDistanceLabel,
  refreshLocationOnOpenOrMovement,
  fetchNearbyProfiles,
  prepareNearbyDeckCards,
} from "./js/index.js";

const { location } = await refreshLocationOnOpenOrMovement({ userId: "user_1" });
const { profiles } = await fetchNearbyProfiles({
  userId: "user_1",
  geohash: location.geohash,
  maxDistanceKm: 25,
});
const cards = prepareNearbyDeckCards(profiles, location, 25);
```

## Running Tests

```bash
python -m unittest tests.test_python_geo -v
npm test
```
