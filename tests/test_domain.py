import json
import unittest

try:
    from backend.domain import apply, DomainError
    from backend.seed import seed
except ImportError:
    apply = None

NOW = 1700000000
AREA = dict(id="delhi", name="Delhi", state="Delhi", lat=28.5, lng=77.2,
            hubs=[dict(id="h",name="Depot",lat=28.51,lng=77.2,available_qty=20)],
            zones=[dict(id=str(i),name="Zone "+str(i),lat=28.5+i*.01,lng=77.2,
                        exposure_type="OPEN_AIR" if i<3 else "RAIN_BASERA",
                        needed_kits=10,covered_kits=0 if i<3 else 8) for i in range(4)])


class ReliefTest(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(apply, "Domain entry point must exist")
        self.s = seed(AREA, NOW)

    def call(self, path, role="SYSTEM", user="a", body=None, now=NOW):
        return apply(self.s, path, body or {}, role, user, now)

    def test_hub_options_and_private_draw(self):
        self.assertEqual(self.call("/santa/hubs","SANTA")["hubs"], [{"id":"h","name":"Depot"}])
        a = self.call("/santa/draw","SANTA",body={"budget_cap":300,"drop_hub_id":"h"})["assignment"]
        self.assertEqual(a["kit"]["exposure_type"],"OPEN_AIR")
        self.assertLessEqual(a["kit"]["cost_inr"],300)
        self.assertNotIn("lat",json.dumps(a))
        self.assertIsNone(self.call("/santa/my-assignment","SANTA","b")["assignment"])
        with self.assertRaises(DomainError):
            self.call("/santa/confirm","SANTA","b",{"assignment_id":a["assignment_id"]})

    def route(self):
        return self.call("/runner/optimize","RUNNER",body={"vehicle_type":"TWO_WHEELER","hub_id":"h"})["route"]

    def test_atomic_route_expiry(self):
        route = self.route()
        self.assertIn(len(route["stops"]),[2,3])
        self.assertLessEqual(route["kit_count"],6)
        lease = self.call("/runner/claim","RUNNER",body=route)["lease"]
        with self.assertRaises(DomainError) as err:
            self.call("/runner/claim","RUNNER","b",route)
        self.assertEqual(err.exception.status,409)
        self.call("/internal/sweep",now=lease["ttl"])
        self.assertEqual(self.s["hubs"]["h"]["available_qty"],20)

    def test_cutoff_and_warn_apply_to_pickup(self):
        lease=self.call("/runner/claim","RUNNER",body=self.route())["lease"]
        self.call("/internal/telemetry",body={"visibility_m":40})
        with self.assertRaises(DomainError):
            self.call("/runner/pickup","RUNNER",body={"lease_id":lease["id"]})
        self.call("/settings","COORDINATOR",body={"threshold_m":50,"policy":"WARN"})
        self.call("/runner/pickup","RUNNER",body={"lease_id":lease["id"]})
        self.call("/internal/sweep",now=NOW+1201)
        self.assertEqual(self.s["leases"][lease["id"]]["status"],"PICKED_UP")

    def test_fallback_reservation_counted_once(self):
        a=self.call("/santa/draw","SANTA",body={"budget_cap":800})["assignment"]
        self.call("/santa/dropout","SANTA",body=a)
        event=next(iter(self.s["outbox"].values()))
        req={"event_id":event["id"]}
        self.call("/internal/expire",body=req)
        self.assertFalse(self.call("/internal/standby",body=req)["matched"])
        self.assertTrue(self.call("/internal/reserve",body=req)["reserved"])
        self.call("/internal/reserve",body=req)
        self.assertEqual(self.s["hubs"]["h"]["available_qty"],19)

    def test_quorum_independence_and_dispatch(self):
        data={"lat":28.51,"lng":77.2,"est_people":12,"exposure_type":"OPEN_AIR"}
        for _ in range(2):
            cell=self.call("/citizen/pin","CITIZEN",body=data)["cell"]
        self.assertEqual(cell["count"],1)
        self.assertEqual(self.call("/internal/promote",body={"cell_id":cell["id"]})["cell"]["status"],"WATCHLIST")
        self.call("/citizen/pin","CITIZEN","b",data)
        self.assertEqual(self.call("/internal/promote",body={"cell_id":cell["id"]})["cell"]["status"],"DISPATCH_READY")

    def test_circle_and_receipt(self):
        result=self.call("/internal/circle")
        self.assertEqual(result["matched"],8)
        a=self.call("/santa/my-assignment","SANTA","demo-santa")["assignment"]
        self.call("/santa/confirm","SANTA","demo-santa",a)
        for i in range(4):
            route=self.route()
            lease=self.call("/runner/claim","RUNNER",body=route)["lease"]
            b={"lease_id":lease["id"]}
            self.call("/runner/pickup","RUNNER",body=b)
            self.call("/runner/deliver","RUNNER",body=b)
            a=self.call("/santa/my-assignment","SANTA","demo-santa")["assignment"]
            if a["receipt"]:
                break
        self.assertIsNotNone(a["receipt"])

    def test_reported_cell_identifier_is_private_in_wish(self):
        self.s["kits"].clear()
        pin = self.call("/citizen/pin","CITIZEN",body={"lat":28.51,"lng":77.2,"est_people":1})["cell"]
        self.call("/citizen/verify","COORDINATOR",body={"cell_id":pin["id"]})
        a = self.call("/santa/draw","SANTA",body={"budget_cap":800})["assignment"]
        self.assertNotIn(pin["id"],json.dumps(a))

    def test_delivered_seed_batch_replenishes_remaining_demand(self):
        self.s = seed({**AREA,"zones":AREA["zones"][:1]},NOW)
        for i in range(2):
            route=self.route()
            self.assertEqual(route["kit_count"],[6,4][i])
            lease=self.call("/runner/claim","RUNNER",body=route)["lease"]
            self.call("/runner/pickup","RUNNER",body={"lease_id":lease["id"]})
            self.call("/runner/deliver","RUNNER",body={"lease_id":lease["id"]})
        self.assertEqual(self.route()["kit_count"],0)

    def test_cutoff_boundaries_and_role_protection(self):
        route=self.route()
        self.call("/internal/telemetry",body={"visibility_m":50,"cutoff_at":NOW+1})
        with self.assertRaises(DomainError) as err:
            self.call("/runner/claim","RUNNER",body=route,now=NOW+1)
        self.assertEqual(err.exception.status,409)
        self.call("/runner/claim","RUNNER",body=route,now=NOW)
        for role in ("CITIZEN","SANTA"):
            with self.assertRaises(DomainError) as err:
                self.call("/warroom/state",role)
            self.assertEqual(err.exception.status,403)

    def test_standby_retries_allocate_only_one_replacement(self):
        self.s["standby"]["backup"]={"budget_cap":800}
        a=self.call("/santa/draw","SANTA",body={"budget_cap":300})["assignment"]
        self.call("/santa/dropout","SANTA",body=a)
        req={"assignment_id":a["assignment_id"]}
        self.assertTrue(self.call("/internal/standby",body=req)["matched"])
        self.assertTrue(self.call("/internal/standby",body=req)["matched"])
        self.assertFalse(self.call("/internal/reserve",body=req)["reserved"])
        b=self.call("/santa/my-assignment","SANTA","backup")["assignment"]
        self.assertEqual(b["kit"]["id"],a["kit"]["id"])
        self.assertEqual(len(self.s["pledges"]),2)

    def test_operator_can_enroll_a_standby(self):
        self.s=seed({**AREA,"standby":[{"santa_id":"reserve-1","budget_cap":500}]},NOW)
        a=self.call("/santa/draw","SANTA",body={"budget_cap":300})["assignment"]
        self.call("/santa/dropout","SANTA",body=a)
        self.assertTrue(self.call("/internal/standby",body=a)["matched"])

    def test_stale_flyover_readings_receive_lower_confidence(self):
        zones=self.call("/warroom/state","COORDINATOR")["zones"]
        by_id={z["id"]:z for z in zones}
        self.assertLess(by_id["2"]["confidence_pct"],by_id["0"]["confidence_pct"])
        self.assertLess(by_id["3"]["urgency_score"],by_id["0"]["urgency_score"])

    def test_private_standby_enrollment_and_removal(self):
        self.call("/santa/standby","SANTA","a",{"enabled":True,"budget_cap":500})
        self.assertEqual(self.call("/santa/my-assignment","SANTA","a")["standby"]["budget_cap"],500)
        self.assertIsNone(self.call("/santa/my-assignment","SANTA","b")["standby"])
        self.call("/santa/standby","SANTA","a",{"enabled":False})
        self.assertIsNone(self.call("/santa/my-assignment","SANTA","a")["standby"])

    def test_area_specific_policy_and_provenance(self):
        self.s=seed({**AREA,"dispatch":{"policy":"WARN","cutoff_at":NOW-1,"threshold_m":150,
                                         "source":"OPERATOR","visibility_m":90}},NOW)
        v=self.call("/warroom/state","COORDINATOR")
        self.assertEqual(v["settings"]["threshold_m"],150)
        self.assertEqual(v["settings"]["source"],"OPERATOR")
        self.assertGreater(v["zones"][0]["latest_station_km"],0)
        self.assertLess(v["zones"][0]["latest_station_at"],NOW)

    def test_sweep_large_backlog_makes_bounded_progress(self):
        area={**AREA,"zones":[{**AREA["zones"][0],"id":str(i)} for i in range(20)]}
        self.s=seed(area,NOW)
        for i in range(50):
            self.call("/santa/draw","SANTA",str(i),{"budget_cap":800})
        result=self.call("/internal/sweep",now=NOW+5200)
        self.assertGreater(result["expired_pledges"],0)
        self.assertLess(result["expired_pledges"],33)
        later=self.call("/internal/sweep",now=NOW+5200)
        self.assertGreater(later["expired_pledges"],0)

    def test_each_dropoff_confirms_only_its_own_kits(self):
        lease = self.call("/runner/claim", "RUNNER", body=self.route())["lease"]
        args = {"lease_id": lease["id"]}
        self.call("/runner/pickup", "RUNNER", body=args)
        stops = lease["stops"]
        self.assertGreater(len(stops), 1)
        for index, stop in enumerate(stops):
            zone = self.s["zones"][stop["zone_id"]]
            initial = zone["covered_kits"]
            body = {**args, "zone_id": stop["zone_id"]}
            for _ in range(2):
                result = self.call("/runner/deliver", "RUNNER", body=body)["lease"]
                self.assertEqual(zone["covered_kits"], initial + stop["quantity"])
                self.assertEqual(sum("delivered_at" in row for row in result["stops"]), index + 1)
            self.assertEqual(result["status"], "DELIVERED" if index + 1 == len(stops) else "PICKED_UP")
            for pending in stops[index+1:]:
                self.assertTrue(all(self.s["kits"][kid]["status"] == "CLAIMED" for kid in pending["kit_ids"]))

    def test_new_cutoff_does_not_revive_expired_pledges(self):
        old = self.call("/santa/draw", "SANTA", "first")["assignment"]
        self.call("/internal/telemetry", body={"cutoff_at": NOW + 10})
        self.call("/internal/telemetry", body={"cutoff_at": NOW + 100}, now=NOW + 11)
        with self.assertRaises(DomainError):
            self.call("/santa/confirm", "SANTA", "first", old, now=NOW + 11)
        fresh = self.call("/santa/draw", "SANTA", "second", now=NOW + 11)["assignment"]
        self.assertEqual(self.call("/internal/sweep", now=NOW + 11)["expired_pledges"], 1)
        self.call("/santa/confirm", "SANTA", "second", fresh, now=NOW + 12)

    def test_empty_fallback_reopens_the_unfunded_wish(self):
        self.s["hubs"]["h"]["available_qty"] = 0
        pledge = self.call("/santa/draw", "SANTA")["assignment"]
        self.call("/santa/dropout", "SANTA", body=pledge)
        self.assertFalse(self.call("/internal/reserve", body=pledge)["reserved"])
        kit = self.s["kits"][pledge["kit"]["id"]]
        self.assertEqual(kit["status"], "OPEN")
        self.assertNotIn("assignment_id", kit)
        self.call("/internal/reserve", body=pledge)
        self.assertEqual(kit["status"], "OPEN")

    def test_absent_readings_use_prior_and_zero_confidence(self):
        self.call("/internal/telemetry", body={"stations": []})
        for zone in self.call("/warroom/state", "COORDINATOR")["zones"]:
            self.assertEqual(zone["confidence_pct"], 0)
            self.assertEqual(zone["aqi_est"], 310)
            self.assertIsNone(zone["latest_station_at"])

    def test_kit_journey_reassignment_and_idempotent_delivery(self):
        def events():
            return self.call("/santa/my-assignment", "SANTA")["assignment"]["journey"]["events"]

        assignment=self.call("/santa/draw","SANTA",body={"budget_cap":800})["assignment"]
        self.call("/santa/confirm","SANTA",body=assignment,now=NOW+1)
        self.call("/santa/confirm","SANTA",body=assignment,now=NOW+2)
        proposal=self.route()
        self.assertIn(assignment["kit"]["id"], proposal["kit_ids"])
        self.call("/runner/claim","RUNNER","first",proposal,NOW+3)
        self.call("/internal/sweep",now=NOW+1204)
        self.assertEqual(events()[-1]["stage"],"RETURNED")
        lease=self.call("/runner/claim","RUNNER","second",self.route(),NOW+1205)["lease"]
        args={"lease_id":lease["id"]}
        for offset in (1206,1207):
            self.call("/runner/pickup","RUNNER","second",args,NOW+offset)
        for offset in (1208,1209):
            self.call("/runner/deliver","RUNNER","second",args,NOW+offset)
        history=events()
        self.assertEqual([row["stage"] for row in history],
                         ["PLEDGED","AT_HUB","CLAIMED","RETURNED","CLAIMED","PICKED_UP","DELIVERED"])
        self.assertEqual([row["at"]-NOW for row in history],[0,1,3,1203,1205,1206,1208])
        self.assertTrue(all(set(row)=={"stage","at"} for row in history))
        self.assertIsNone(self.call("/santa/my-assignment","SANTA","stranger")["assignment"])

    def test_comparison_is_read_only_and_claim_rechecks_stock(self):
        params={"hub_id":"h","vehicle_type":"TWO_WHEELER"}
        same=json.dumps(self.s,sort_keys=True)
        preview=self.call("/runner/optimize","RUNNER",body={
            **params,"compare_with":{"hub_id":"h","vehicle_type":"HATCHBACK"}})
        self.assertEqual(preview["compared_at"], NOW)
        self.assertGreater(preview["alternative"]["kit_count"],preview["route"]["kit_count"])
        self.assertEqual(same,json.dumps(self.s,sort_keys=True))
        self.call("/runner/claim","RUNNER","one",preview["route"])
        with self.assertRaises(DomainError) as conflict:
            self.call("/runner/claim","RUNNER","two",preview["alternative"])
        self.assertEqual(conflict.exception.status,409)
        for invalid in [None,{},params,{"hub_id":"h","vehicle_type":"VAN"}]:
            with self.assertRaises(DomainError):
                self.call("/runner/optimize","RUNNER",body={**params,"compare_with":invalid})

    def test_release_preserves_donor_bundle_and_returns_only_free_stock(self):
        pledge=self.call("/santa/draw","SANTA",body={"budget_cap":500})["assignment"]
        self.call("/santa/confirm","SANTA",body=pledge)
        def hub():
            return self.call("/warroom/state","COORDINATOR")["hubs"][0]
        original=hub()
        self.assertEqual(original["awaiting_runner"],1)
        proposal=self.route()
        proposal["contents"]={"fake":["fake"]}
        lease=self.call("/runner/claim","RUNNER",body=proposal)["lease"]
        self.assertEqual(lease["contents"][pledge["kit"]["id"]],pledge["kit"]["items"])
        self.assertNotIn("fake",lease["contents"])
        self.assertEqual(hub()["awaiting_runner"],0)
        args={"lease_id":lease["id"]}
        with self.assertRaises(DomainError):
            self.call("/runner/release","RUNNER","other",args)
        for _ in range(2):
            result=self.call("/runner/release","RUNNER",body=args,now=NOW+10)
            self.assertEqual(result["lease"]["status"],"RELEASED")
        for key in ("available_qty","reserved_qty","awaiting_runner"):
            self.assertEqual(original[key],hub()[key])
        with self.assertRaises(DomainError):
            self.call("/runner/pickup","RUNNER",body=args)
        self.assertEqual(self.call("/santa/my-assignment","SANTA")["assignment"]["journey"]["events"][-1]["stage"],"UNCLAIMED")
        other=self.call("/runner/claim","RUNNER","other",self.route(),NOW+11)["lease"]
        self.call("/runner/pickup","RUNNER","other",{"lease_id":other["id"]},NOW+12)
        with self.assertRaises(DomainError):
            self.call("/runner/release","RUNNER","other",{"lease_id":other["id"]},NOW+13)
