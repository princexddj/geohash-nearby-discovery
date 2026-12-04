# Android Porting Guide (Capacitor & Native Kotlin)

This TypeScript architecture is structured around pure math/geohash utilities (`src/geohash.ts`, `src/distance.ts`) and three lightweight adapter interfaces (`LocationProvider`, `LocationCacheStorage`, `LocationSyncTransport` in `src/types.ts`) so it works immediately in Capacitor Android and ports 1-to-1 to native Kotlin.

## Option A: Capacitor Android (TypeScript directly)

1. Install `@capacitor/geolocation` and `@capacitor/app` in your Capacitor project.
2. Keep **coarse-only** permission in `android/app/src/main/AndroidManifest.xml` (no `ACCESS_FINE_LOCATION`):
   ```xml
   <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
   ```
3. Wire `createCapacitorLocationProvider(Geolocation)`:
   ```ts
   import { Geolocation } from "@capacitor/geolocation";
   import { App } from "@capacitor/app";
   import {
     LocationService,
     createCapacitorLocationProvider,
   } from "geohash-nearby-discovery";

   const locationService = new LocationService({
     provider: createCapacitorLocationProvider(Geolocation),
   });

   // Refresh only on app open & resume (>1 km movement only)
   await locationService.refreshOnOpenOrMovement({ userId: "user_123" });
   App.addListener("appStateChange", ({ isActive }) => {
     if (isActive) {
       void locationService.refreshOnOpenOrMovement({ userId: "user_123" });
     }
   });
   ```

## Option B: Native Android (Kotlin Port Mapping)

Every TypeScript module maps directly to Kotlin:

| TypeScript Module / Contract | Kotlin Android Equivalent |
| --- | --- |
| `src/geohash.ts` | `Geohash.kt` (pure Kotlin math, zero Android deps) |
| `src/distance.ts` (`calculateDistanceKm`) | `Distance.kt` (Haversine using `kotlin.math.*`) |
| `LocationProvider` | `FusedLocationProviderClient` with `Priority.PRIORITY_BALANCED_POWER_ACCURACY` or `PRIORITY_LOW_POWER` (`ACCESS_COARSE_LOCATION`) |
| `LocationCacheStorage` | `SharedPreferences` (`getString` / `edit().putString(...).apply()`) |
| `LocationSyncTransport` | Retrofit / OkHttp `PUT /api/users/{id}/location` |
| `LocationService.refreshOnOpenOrMovement` | Called from `ProcessLifecycleOwner` `ON_START` / `Activity.onStart()` |

### Key Android Rules to Preserve
- Request `Manifest.permission.ACCESS_COARSE_LOCATION` only (avoid `ACCESS_FINE_LOCATION` and continuous `requestLocationUpdates`).
- Truncate `lat`/`lng` to 3 decimal places (`round(coord * 1000.0) / 1000.0`) before saving to `SharedPreferences` or sending to the backend.
- Never display raw `lat`/`lng` or `geohash` in Compose/XML views — always use `formatDistanceLabel(calculateDistanceKm(...))`.
