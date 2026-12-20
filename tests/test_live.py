import os
import unittest
from tempfile import TemporaryDirectory
from unittest.mock import patch

from backend import conditions
from backend.areas import registry
from backend.domain_common import DomainError
from backend.service import city_conditions, invoke, store

NOW = 1800000000


class LiveOperations(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.enterContext(patch.dict(os.environ, LIVE_DATA="true", AREA_CONFIG="", TABLE_NAME="",
                                     LOCAL_DB=directory.name+"/live.db"))
        store.cache_clear()
        self.addCleanup(store.cache_clear)
        self.clock = self.enterContext(patch("backend.service.time.time", return_value=NOW))
        self.fetch = self.enterContext(patch("backend.conditions.fetch", side_effect=self.provider))

    @staticmethod
    def provider(url, params):
        rows = {"time": [NOW+i*3600 for i in range(24)]}
        if url == conditions.AIR:
            rows["pm2_5"] = [45.2]*24
        else:
            rows.update(visibility=[700, 200, 40]+[900]*21, temperature_2m=[8]*24)
        return {"hourly":rows}

    def call(self, path="/warroom/state", body=None, role="COORDINATOR", user="actor"):
        return invoke("delhi", path, body or {}, role, user)

    def test_city_registry_does_not_import_training_records(self):
        self.assertEqual(len(registry()),112)
        for city in registry().values():
            self.assertTrue(city["live"])
            self.assertFalse(city["zones"] or city["hubs"] or city.get("standby"))
        first = self.call()
        self.assertFalse(first["zones"] or first["hubs"])
        self.assertEqual(first["settings"]["cutoff_at"],NOW+7200)
        self.call("/settings",dict(policy="HOLD",threshold_m=250))
        self.assertEqual(self.call()["settings"]["cutoff_at"],NOW+3600)
        outlook = city_conditions("delhi")
        self.assertEqual(len(outlook["hours"]),12)
        self.assertEqual(outlook["hours"][0]["pm2_5"],45.2)
        self.assertEqual(self.fetch.call_count,2)

    def test_visibility_outage_preserves_air_and_blocks_warn(self):
        def partial(url, params):
            if url == conditions.WEATHER:
                raise TimeoutError()
            return self.provider(url, params)
        self.fetch.side_effect=partial
        self.call("/settings",dict(policy="WARN",threshold_m=50))
        cfg = self.call()["settings"]
        self.assertIsNone(cfg["visibility_m"])
        self.assertEqual(cfg["pm25"],45.2)
        with self.assertRaisesRegex(DomainError,"Visibility unavailable"):
            self.call("/runner/claim",dict(hub_id=self.hub()["id"],vehicle_type="TWO_WHEELER"),"RUNNER")

    def test_stale_cache_expires_and_does_not_synthesize_data(self):
        city_conditions("delhi")
        self.fetch.side_effect=TimeoutError()
        self.clock.return_value=NOW+3600
        self.assertEqual(self.call()["settings"]["visibility_m"],200)
        self.clock.return_value=NOW+7200
        self.assertFalse(city_conditions("delhi")["hours"])
        cfg = self.call()["settings"]
        self.assertIsNone(cfg["visibility_m"])
        self.assertIsNone(cfg["temp_c"])
        self.assertIsNone(cfg["pm25"])

    def test_bad_provider_times_rejected(self):
        self.fetch.side_effect=None
        self.fetch.return_value={"hourly":{"time":[NOW,NOW+7200],"visibility":[500,100]}}
        self.assertFalse(city_conditions("delhi")["hours"])

    def hub(self):
        return self.call("/settings",dict(action="register_hub",name="Testing only",
                         lat=28.627,lng=77.209,available_qty=8,verified=True))["hub"]

    def test_private_history_is_scoped_and_does_not_include_anonymous_pins(self):
        def account(user, **data):
            return self.call("/citizen/reports",data,"MEMBER",user)
        body = dict(lat=28.63,lng=77.2,est_people=3)
        self.call("/citizen/pin",body,"CITIZEN","anonymous")
        self.assertEqual(account("a",action="save",**body),{"saved":True})
        self.assertEqual(account("b",action="history",owner="a"),{"reports":[]})
        result = account("a",action="history")["reports"]
        self.assertEqual(len(result),1)
        self.assertEqual(set(result[0]),{"created","status","exposure"})
        self.assertEqual(result[0]["status"],"REVIEW")
        cell = self.call()["cells"][0]
        self.call("/citizen/verify",dict(cell_id=cell["id"],est_people=3))
        self.assertEqual(account("a",action="history")["reports"][0]["status"],"VERIFIED")

    def test_verified_report_to_delivery_and_stock_race(self):
        hub = self.hub()
        with self.assertRaises(DomainError):
            self.hub()
        for actor in ("one","two"):
            receipt=self.call("/citizen/pin",dict(lat=28.63,lng=77.2,est_people=40),"CITIZEN",actor)
        self.assertEqual(set(receipt),{"ticket"})
        def progress():
            return self.call("/citizen/pin",dict(action="status",**receipt),"CITIZEN")
        self.assertEqual(progress(),{"status":"REVIEW"})
        cell=self.call()["cells"][0]
        self.call("/internal/promote",dict(cell_id=cell["id"]),"SYSTEM")
        self.assertFalse(self.call()["zones"])
        self.call("/citizen/verify",dict(cell_id=cell["id"],est_people=3))
        self.assertEqual(progress(),{"status":"VERIFIED"})
        zone=self.call()["zones"][0]
        self.assertIsNone(zone["aqi_est"])
        self.assertEqual(zone["needed_kits"],3)
        route=self.call("/runner/optimize",dict(hub_id=hub["id"],vehicle_type="TWO_WHEELER"),"RUNNER")["route"]
        lease=self.call("/runner/claim",route,"RUNNER")["lease"]
        with self.assertRaisesRegex(DomainError,"Stock changed"):
            self.call("/settings",dict(action="count_stock",hub_id=hub["id"],version=1,available_qty=8))
        self.call("/runner/pickup",dict(lease_id=lease["id"]),"RUNNER")
        self.assertFalse(self.call()["tickets"]["stops"])
        pin=self.call(user="lead")["tickets"]["stops"][0]["pin"]
        attempt=dict(lease_id=lease["id"],zone_id=zone["id"])
        self.assertTrue(self.call("/runner/deliver",attempt,"RUNNER")["invalid_pin"])
        self.assertNotIn("ticket",self.call("/runner/my-lease",{},"RUNNER")["lease"]["stops"][0])
        self.call("/runner/deliver",dict(attempt,pin=pin),"RUNNER")
        self.assertFalse(self.call(user="lead")["tickets"]["stops"])
        self.assertEqual(self.call()["zones"][0]["covered_kits"],3)
        self.assertEqual(progress(),{"status":"DELIVERED"})
        new=self.call("/citizen/pin",dict(lat=28.63,lng=77.2,est_people=2),"CITIZEN","two")
        self.assertNotEqual(receipt,new)
        self.assertEqual(self.call("/citizen/pin",dict(action="status",**new),"CITIZEN"),{"status":"REVIEW"})
        self.assertEqual(progress(),{"status":"DELIVERED"})

    def test_two_party_kit_and_queue_replay(self):
        hub=self.hub()
        body=dict(lat=28.63,lng=77.2,est_people=1,request_id='cfd82317-65c2-46bd-94cb-862ee87d72ac')
        self.assertEqual(self.call('/citizen/pin',body,'CITIZEN','one'),
                         self.call('/citizen/pin',body,'CITIZEN','two'))
        cell=self.call()['cells'][0]
        self.call('/citizen/verify',dict(cell_id=cell['id'],est_people=1))
        pledge=self.call('/santa/draw',dict(drop_hub_id=hub['id'],budget_cap=800),'SANTA','owner')['assignment']
        ticket=dict(assignment_id=pledge['assignment_id'],pin=pledge['pin'])
        for path,role in [('/santa/confirm','SANTA'),('/handoff','COORDINATOR')]:
            with self.assertRaises(DomainError):
                self.call(path,ticket,role,'owner')
        self.assertTrue(self.call('/handoff',{**ticket,'pin':'bad'})['invalid_pin'])
        self.assertEqual(self.call()['hubs'][0]['reserved_qty'],0)
        self.call('/handoff',ticket)
        self.assertEqual(self.call()['hubs'][0]['reserved_qty'],1)
        with self.assertRaises(DomainError):
            self.call('/handoff',ticket)
        self.assertNotIn('pin',self.call('/santa/my-assignment',{},'SANTA','owner')['assignment'])

    @patch.dict(os.environ,OPENAQ_API_KEY='fixture')
    @patch('backend.conditions.station_batch')
    def test_air_without_zones_and_cached_public_fields(self,batch):
        batch.return_value=[dict(station_id=1,name='public monitor',provider='test',lat=28.63,lng=77.2,
                                 observed_at=NOW-3600,pm25=60,aqi=100)]
        result=city_conditions('delhi')
        self.assertEqual(result['stations'][0]['pm25'],60)
        self.assertNotIn('lat',result['stations'][0])
        self.assertEqual(city_conditions('delhi'),result)
        self.assertEqual(batch.call_count,1)
        self.clock.return_value=NOW+21601
        self.assertFalse(city_conditions('delhi')['stations'])
