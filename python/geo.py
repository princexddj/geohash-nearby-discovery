"""
Privacy-first, full-world Base32 Geohash utilities.
Supports discovery from <1 km up to global ("world") scale with zero paid APIs
and zero backend trigonometric distance queries.
"""

import math
from typing import Any, Dict, List, Optional, Tuple

_BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz"
_BITS = (16, 8, 4, 2, 1)
_KM_PER_DEG_LAT = 111.32
GLOBAL_RADIUS_THRESHOLD_KM = 5000.0


def truncate_coordinate(value: float, decimals: int = 3) -> float:
    """
    Round a coordinate to 3 decimal places (~110m precision) before persistence
    to protect user privacy and prevent triangulation.
    """
    rounded = round(float(value), decimals)
    return 0.0 if rounded == 0.0 else rounded


def sanitize_coordinates(lat: float, lng: float) -> Tuple[float, float]:
    """Validate bounds and truncate latitude/longitude to 3 decimal places."""
    if not (-90.0 <= lat <= 90.0):
        raise ValueError(f"Latitude out of range [-90, 90]: {lat}")
    if not (-180.0 <= lng <= 180.0):
        raise ValueError(f"Longitude out of range [-180, 180]: {lng}")
    return truncate_coordinate(lat, 3), truncate_coordinate(lng, 3)


def encode_geohash(lat: float, lng: float, precision: int = 5) -> str:
    """Encode latitude and longitude into a Base32 geohash string."""
    if precision < 1 or precision > 12:
        raise ValueError(f"Geohash precision must be between 1 and 12, got {precision}")

    lat_min, lat_max = -90.0, 90.0
    lng_min, lng_max = -180.0, 180.0

    geohash: List[str] = []
    bit_idx = 0
    ch = 0
    even_bit = True

    while len(geohash) < precision:
        if even_bit:
            mid = (lng_min + lng_max) / 2.0
            if lng >= mid:
                ch |= _BITS[bit_idx]
                lng_min = mid
            else:
                lng_max = mid
        else:
            mid = (lat_min + lat_max) / 2.0
            if lat >= mid:
                ch |= _BITS[bit_idx]
                lat_min = mid
            else:
                lat_max = mid

        even_bit = not even_bit
        if bit_idx < 4:
            bit_idx += 1
        else:
            geohash.append(_BASE32[ch])
            bit_idx = 0
            ch = 0

    return "".join(geohash)


def decode_geohash_bounds(geohash: str) -> Tuple[float, float, float, float]:
    """Return (min_lat, max_lat, min_lng, max_lng) bounding box for a geohash."""
    if not geohash:
        raise ValueError("Geohash cannot be empty")

    lat_min, lat_max = -90.0, 90.0
    lng_min, lng_max = -180.0, 180.0
    even_bit = True

    for char in geohash.lower():
        idx = _BASE32.find(char)
        if idx == -1:
            raise ValueError(f"Invalid geohash character: {char!r}")
        for mask in _BITS:
            if even_bit:
                mid = (lng_min + lng_max) / 2.0
                if idx & mask:
                    lng_min = mid
                else:
                    lng_max = mid
            else:
                mid = (lat_min + lat_max) / 2.0
                if idx & mask:
                    lat_min = mid
                else:
                    lat_max = mid
            even_bit = not even_bit

    return lat_min, lat_max, lng_min, lng_max


def get_geohash_dimensions_km(geohash: str) -> Tuple[float, float, float]:
    """Return (height_km, width_km, min_span_km) for a geohash cell at its latitude."""
    min_lat, max_lat, min_lng, max_lng = decode_geohash_bounds(geohash)
    center_lat = (min_lat + max_lat) / 2.0
    height_km = (max_lat - min_lat) * _KM_PER_DEG_LAT
    width_km = max(
        0.0,
        (max_lng - min_lng) * _KM_PER_DEG_LAT * math.cos(math.radians(center_lat)),
    )
    return height_km, width_km, min(height_km, width_km)


def get_geohash_neighbors(geohash: str) -> List[str]:
    """
    Compute the 8 adjacent neighboring geohash cells (N, NE, E, SE, S, SW, W, NW)
    so border edge cases are included in prefix queries.
    """
    min_lat, max_lat, min_lng, max_lng = decode_geohash_bounds(geohash)
    center_lat = (min_lat + max_lat) / 2.0
    center_lng = (min_lng + max_lng) / 2.0
    lat_step = max_lat - min_lat
    lng_step = max_lng - min_lng
    precision = len(geohash)

    neighbors: List[str] = []
    seen = {geohash.lower()}

    for d_lat in (-1, 0, 1):
        for d_lng in (-1, 0, 1):
            if d_lat == 0 and d_lng == 0:
                continue
            n_lat = center_lat + d_lat * lat_step
            if n_lat < -90.0 or n_lat > 90.0:
                continue
            n_lng = ((center_lng + d_lng * lng_step + 180.0) % 360.0) - 180.0
            neighbor_hash = encode_geohash(n_lat, n_lng, precision=precision)
            if neighbor_hash not in seen:
                seen.add(neighbor_hash)
                neighbors.append(neighbor_hash)

    return neighbors


def get_search_plan(
    geohash: Optional[str] = None,
    max_distance_km: Optional[float] = None,
    global_mode: bool = False,
) -> Dict[str, Any]:
    """
    Build a full-world adaptive geohash query plan:
    - Selects precision 5 down to 1 so the 3x3 cell grid guarantees coverage for
      `max_distance_km` at the user's latitude.
    - Switches to `mode="global"` for worldwide/continental discovery (>=5000 km or global_mode=True).
    """
    if global_mode or (
        max_distance_km is not None and max_distance_km >= GLOBAL_RADIUS_THRESHOLD_KM
    ):
        return {"mode": "global", "precision": 0, "prefixes": []}

    if not geohash or not geohash.strip():
        raise ValueError("Geohash cannot be empty unless global_mode is enabled")

    clean_hash = geohash.strip().lower()
    decode_geohash_bounds(clean_hash)

    max_precision = min(5, len(clean_hash))
    if max_distance_km is None:
        prefix = clean_hash[:max_precision]
        return {
            "mode": "prefix",
            "precision": max_precision,
            "prefixes": [prefix, *get_geohash_neighbors(prefix)],
        }

    if max_distance_km <= 0:
        raise ValueError(f"max_distance_km must be positive, got {max_distance_km}")

    for precision in range(max_precision, 0, -1):
        candidate = clean_hash[:precision]
        _, _, min_span_km = get_geohash_dimensions_km(candidate)
        if min_span_km >= max_distance_km:
            return {
                "mode": "prefix",
                "precision": precision,
                "prefixes": [candidate, *get_geohash_neighbors(candidate)],
            }

    return {"mode": "global", "precision": 0, "prefixes": []}


def get_search_prefixes(
    geohash: str,
    max_distance_km: Optional[float] = None,
) -> List[str]:
    """Return geohash prefixes for the 3x3 search grid (empty list for global mode)."""
    return get_search_plan(geohash, max_distance_km=max_distance_km)["prefixes"]
