"""Unit and FastAPI router tests for privacy-first location & geohash discovery."""

import unittest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from python.fastapi_router import create_nearby_router
from python.geo import (
    encode_geohash,
    get_geohash_neighbors,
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

    def test_search_prefixes_include_center_plus_neighbors(self):
        center = encode_geohash(20.296, 85.825, precision=5)
        prefixes_5 = get_search_prefixes(center)
        self.assertEqual(len(prefixes_5), 9)
        self.assertEqual(prefixes_5[0], center)
        self.assertTrue(all(len(p) == 5 for p in prefixes_5))

        prefixes_4 = get_search_prefixes(center, max_distance_km=25)
        self.assertEqual(len(prefixes_4), 9)
        self.assertTrue(all(len(p) == 4 for p in prefixes_4))


class TestUserStoreAndRouter(unittest.TestCase):
    def test_user_store_truncates_and_queries_geohash_neighbors(self):
        store = UserStore(db_path=":memory:", seed_demo=True)
        updated = store.update_location("user_maya", lat=20.296199, lng=85.824899)
        self.assertEqual(updated["lat"], 20.296)
        self.assertEqual(updated["lng"], 85.825)
        self.assertEqual(len(updated["geohash"]), 5)

        nearby = store.find_nearby_users(
            geohash=updated["geohash"],
            exclude_user_id="user_maya",
            max_distance_km=10,
        )
        ids = {p["id"] for p in nearby["profiles"]}
        self.assertIn("user_aerin", ids)
        self.assertIn("user_ananya", ids)
        self.assertNotIn("user_maya", ids)
        self.assertNotIn("user_mumbai_far", ids)

    def test_fastapi_router_location_and_nearby_discovery(self):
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
        self.assertEqual(len(body["geohash"]), 5)

        res_nearby = client.get(
            "/api/users/nearby",
            params={"user_id": "user_test_geo", "geohash": body["geohash"], "max_distance_km": 10},
        )
        self.assertEqual(res_nearby.status_code, 200)
        nearby_data = res_nearby.json()
        self.assertEqual(len(nearby_data["search_prefixes"]), 9)
        ids = {p["id"] for p in nearby_data["profiles"]}
        self.assertIn("user_aerin", ids)
        self.assertNotIn("user_mumbai_far", ids)
        self.assertNotIn("user_test_geo", ids)


if __name__ == "__main__":
    unittest.main()
