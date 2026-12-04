"""Unit and FastAPI router tests for privacy-first full-world location & geohash discovery."""

import unittest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from python.fastapi_router import create_nearby_router
from python.geo import (
    encode_geohash,
    get_geohash_neighbors,
    get_search_plan,
    get_search_prefixes,
    sanitize_coordinates,
    truncate_coordinate,
)
from python.user_store import UserStore


class TestGeohashAndPrivacy(unittest.TestCase):
    def test_truncate_coordinate_three_decimals(self):
        self.assertEqual(truncate_coordinate(20.2964912, 3), 20.296)
        self.assertEqual(truncate_coordinate(85.8245123, 3), 85.825)
        self.assertEqual(truncate_coordinate(-0.0001, 3), 0.0)

    def test_sanitize_coordinates_bounds(self):
        with self.assertRaises(ValueError):
            sanitize_coordinates(91.0, 0.0)
        with self.assertRaises(ValueError):
            sanitize_coordinates(0.0, 181.0)

    def test_known_geohash_encoding(self):
        self.assertEqual(encode_geohash(57.64911, 10.40744, precision=5), "u4pru")
        self.assertEqual(encode_geohash(57.64911, 10.40744, precision=11), "u4pruydqqvj")

    def test_neighbors_include_all_eight_cells(self):
        center = encode_geohash(20.296, 85.825, precision=5)
        neighbors = get_geohash_neighbors(center)
        self.assertEqual(len(neighbors), 8)
        self.assertNotIn(center, neighbors)
        self.assertEqual(len(set(neighbors)), 8)

    def test_adaptive_full_world_search_plans(self):
        center = encode_geohash(20.296, 85.825, precision=5)

        p5 = get_search_plan(center, max_distance_km=3)
        self.assertEqual(p5["mode"], "prefix")
        self.assertEqual(p5["precision"], 5)
        self.assertEqual(len(p5["prefixes"]), 9)

        p4 = get_search_plan(center, max_distance_km=15)
        self.assertEqual(p4["mode"], "prefix")
        self.assertEqual(p4["precision"], 4)

        p3 = get_search_plan(center, max_distance_km=100)
        self.assertEqual(p3["mode"], "prefix")
        self.assertEqual(p3["precision"], 3)

        p2 = get_search_plan(center, max_distance_km=500)
        self.assertEqual(p2["mode"], "prefix")
        self.assertEqual(p2["precision"], 2)

        global_plan = get_search_plan(center, max_distance_km=12000)
        self.assertEqual(global_plan["mode"], "global")
        self.assertEqual(global_plan["prefixes"], [])
        self.assertEqual(get_search_prefixes(center, max_distance_km=12000), [])


class TestUserStoreAndRouter(unittest.TestCase):
    def test_user_store_supports_local_and_global_discovery(self):
        store = UserStore(db_path=":memory:", seed_demo=True)
        store.upsert_user(
            {
                "id": "user_tokyo",
                "name": "Kenji",
                "age": 29,
                "city": "Tokyo",
                "lat": 35.6762,
                "lng": 139.6503,
            }
        )
        updated = store.update_location("user_maya", lat=20.296199, lng=85.824899)
        self.assertEqual(updated["lat"], 20.296)
        self.assertEqual(updated["lng"], 85.825)
        self.assertEqual(len(updated["geohash"]), 5)

        # 10 km query stays local
        local_res = store.find_nearby_users(
            geohash=updated["geohash"],
            exclude_user_id="user_maya",
            max_distance_km=10,
        )
        local_ids = {p["id"] for p in local_res["profiles"]}
        self.assertIn("user_aerin", local_ids)
        self.assertNotIn("user_mumbai_far", local_ids)
        self.assertNotIn("user_tokyo", local_ids)

        # 2000 km query includes Mumbai (~1367 km) but excludes Tokyo (~5700 km)
        regional_res = store.find_nearby_users(
            geohash=updated["geohash"],
            exclude_user_id="user_maya",
            max_distance_km=2000,
        )
        regional_ids = {p["id"] for p in regional_res["profiles"]}
        self.assertIn("user_mumbai_far", regional_ids)
        self.assertNotIn("user_tokyo", regional_ids)

        # Worldwide query includes Tokyo as well
        world_res = store.find_nearby_users(
            geohash=updated["geohash"],
            exclude_user_id="user_maya",
            global_mode=True,
        )
        world_ids = {p["id"] for p in world_res["profiles"]}
        self.assertIn("user_aerin", world_ids)
        self.assertIn("user_mumbai_far", world_ids)
        self.assertIn("user_tokyo", world_ids)

    def test_fastapi_router_location_and_worldwide_discovery(self):
        app = FastAPI()
        store = UserStore(db_path=":memory:", seed_demo=True)
        app.include_router(create_nearby_router(store))
        client = TestClient(app)

        res_put = client.put(
            "/api/users/user_test_geo/location",
            json={"lat": 20.296482, "lng": 85.824911, "city": "Bhubaneswar"},
        )
        self.assertEqual(res_put.status_code, 200)
        body = res_put.json()
        self.assertEqual(body["lat"], 20.296)
        self.assertEqual(body["lng"], 85.825)

        res_local = client.get(
            "/api/users/nearby",
            params={"user_id": "user_test_geo", "geohash": body["geohash"], "max_distance_km": 10},
        )
        self.assertEqual(res_local.status_code, 200)
        self.assertEqual(res_local.json()["mode"], "prefix")
        self.assertNotIn("user_mumbai_far", {p["id"] for p in res_local.json()["profiles"]})

        res_world = client.get(
            "/api/users/nearby",
            params={"user_id": "user_test_geo", "global": "true"},
        )
        self.assertEqual(res_world.status_code, 200)
        self.assertEqual(res_world.json()["mode"], "global")
        self.assertIn("user_mumbai_far", {p["id"] for p in res_world.json()["profiles"]})


if __name__ == "__main__":
    unittest.main()
