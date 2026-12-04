"""
Drop-in FastAPI router for privacy-first location updates and full-world geohash discovery.
"""

from typing import List, Optional
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from python.geo import encode_geohash, sanitize_coordinates
from python.user_store import UserStore


class LocationUpdateRequest(BaseModel):
    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    city: Optional[str] = None


class UserUpsertRequest(BaseModel):
    name: Optional[str] = None
    age: Optional[int] = Field(default=None, ge=18, le=120)
    city: Optional[str] = None
    bio: Optional[str] = None
    avatar: Optional[str] = None
    photos: Optional[List[str]] = None
    looking_for: Optional[List[str]] = None
    interests: Optional[List[str]] = None
    is_verified: Optional[bool] = None
    lat: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    lng: Optional[float] = Field(default=None, ge=-180.0, le=180.0)
    max_distance_km: Optional[int] = Field(default=None, ge=1, le=20050)
    incognito: Optional[bool] = None


def create_nearby_router(store: UserStore) -> APIRouter:
    router = APIRouter(prefix="/api/users", tags=["nearby-discovery"])

    @router.get("/nearby")
    def get_nearby_users(
        user_id: Optional[str] = Query(default=None),
        geohash: Optional[str] = Query(default=None, min_length=1, max_length=12),
        lat: Optional[float] = Query(default=None, ge=-90.0, le=90.0),
        lng: Optional[float] = Query(default=None, ge=-180.0, le=180.0),
        max_distance_km: Optional[float] = Query(default=None, gt=0.0, le=20050.0),
        global_mode: bool = Query(default=False, alias="global"),
        limit: int = Query(default=50, ge=1, le=200),
    ):
        target_geohash = geohash.strip().lower() if geohash else None

        if not target_geohash and lat is not None and lng is not None:
            r_lat, r_lng = sanitize_coordinates(lat, lng)
            target_geohash = encode_geohash(r_lat, r_lng, precision=5)

        if not target_geohash and user_id:
            current_user = store.get_user(user_id)
            if current_user and current_user.get("geohash"):
                target_geohash = current_user["geohash"]

        if not target_geohash and not global_mode:
            raise HTTPException(
                status_code=400,
                detail="Provide geohash, lat/lng, user_id with stored location, or global=true",
            )

        try:
            result = store.find_nearby_users(
                geohash=target_geohash,
                exclude_user_id=user_id,
                max_distance_km=max_distance_km,
                global_mode=global_mode,
                limit=limit,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

        return {
            "geohash": target_geohash or "",
            "mode": result["mode"],
            "precision": result["precision"],
            "search_prefixes": result["search_prefixes"],
            "count": len(result["profiles"]),
            "profiles": result["profiles"],
        }

    @router.get("/{user_id}")
    def get_user_profile(user_id: str):
        user = store.get_user(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        return user

    @router.put("/{user_id}")
    def upsert_user_profile(user_id: str, payload: UserUpsertRequest):
        data = {k: v for k, v in payload.model_dump().items() if v is not None}
        data["id"] = user_id
        try:
            return store.upsert_user(data)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.put("/{user_id}/location")
    def update_user_location(user_id: str, payload: LocationUpdateRequest):
        try:
            updated = store.update_location(
                user_id=user_id,
                lat=payload.lat,
                lng=payload.lng,
                city=payload.city,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

        return {
            "id": updated["id"],
            "lat": updated["lat"],
            "lng": updated["lng"],
            "geohash": updated["geohash"],
            "city": updated["city"],
            "updated_at": updated["updated_at"],
        }

    return router
