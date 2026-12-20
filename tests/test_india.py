import os
import unittest
from unittest.mock import patch

from backend.areas import registry
from backend.seed import seed
from backend.domain import apply
from backend.scoring import distance


class AreaCoverage(unittest.TestCase):
    @patch.dict(os.environ, {"INDIA_DEMO":"true","AREA_CONFIG":""})
    def test_sample_rollout(self):
        cities=registry()
        self.assertEqual(len({a["state"] for a in cities.values()}),36)
        self.assertGreaterEqual(len(cities),112)
        for city in cities.values():
            with self.subTest(city=city["id"]):
                self.assertTrue(city["sample"])
                for point in city["hubs"]+city["zones"]:
                    self.assertLess(distance(city,point),100)
                state=seed(city,1700000000)
                result=apply(state,"/runner/optimize",{"vehicle_type":"TWO_WHEELER","hub_id":"h1"},
                             "RUNNER","test",1700000000)
                self.assertGreater(result["route"]["kit_count"],0)
                apply(state,"/citizen/pin",{"lat":city["lat"],"lng":city["lng"],"est_people":3},
                      "CITIZEN","test",1700000000)

    @patch.dict(os.environ, {"INDIA_DEMO":"true","AREA_CONFIG":"backend/config/areas.json"})
    def test_operator_registry_is_not_augmented(self):
        self.assertEqual(set(registry()),{"delhi","patna","lucknow"})
