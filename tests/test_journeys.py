"""Integration checks use the real JSON handler, worker and a fresh SQLite database."""
from unittest import TestCase
from unittest.mock import patch
from tempfile import TemporaryDirectory
import json
import os
from backend.api import handler
from backend.local import maintain
from backend.service import store


class Journeys(TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        env = patch.dict(os.environ, {'LOCAL_DB':directory.name+'/app.db','TABLE_NAME':'',
                          'LIVE_DATA':'false','ENABLE_DEMO_AUTH':'true','PIN_SALT':'test-only'})
        env.start()
        self.addCleanup(env.stop)
        store.cache_clear()
        self.addCleanup(store.cache_clear)

    def call(self, role, path, body=None, area='patna', user=None, ip='127.0.0.1', status=200):
        response=handler({'rawPath':path, 'requestContext':{'http':{'method':'GET' if body is None else 'POST',
                         'sourceIp':ip}}, 'headers':{'x-area-id':area, 'x-demo-role':role,
                         'x-demo-user-id':user or 'demo-'+role.lower()},'body':json.dumps(body or {})},None)
        self.assertEqual(response['statusCode'],status,response['body'])
        return json.loads(response['body'])

    def test_two_policies_against_the_same_fog_and_route(self):
        self.call('COORDINATOR','/simulator/trigger',{'action':'PRE_FOG_DROPOUT'})
        maintain('patna')
        state=self.call('COORDINATOR','/warroom/state')
        self.assertEqual(sum(h['reserved_qty'] for h in state['hubs']),1)
        route=self.call('RUNNER','/runner/optimize',{'vehicle_type':'TWO_WHEELER','hub_id':'h1'})['route']
        self.call('RUNNER','/runner/claim',route,status=409)
        self.call('COORDINATOR','/settings',{'policy':'WARN','threshold_m':50})
        claim=self.call('RUNNER','/runner/claim',route)
        self.assertTrue(claim['warning'])
        self.assertEqual(self.call('COORDINATOR','/warroom/state',area='lucknow')['settings']['policy'],'HOLD')

    def test_race_uses_twenty_real_claims(self):
        report=self.call('COORDINATOR','/simulator/trigger',{'action':'CONCURRENT_CLAIMS'})
        self.assertEqual((report['claimed'],report['rerouted']), (1,19))
        self.assertEqual(len(self.call('COORDINATOR','/warroom/state')['leases']),1)

    def test_public_quorum_and_privacy(self):
        body={'lat':25.62,'lng':85.16,'est_people':4,'exposure_type':'OPEN_AIR'}
        first=self.call('CITIZEN','/citizen/pin',body)
        duplicate=self.call('CITIZEN','/citizen/pin',body,user='spoof')
        self.assertEqual(first,duplicate)
        self.call('CITIZEN','/citizen/pin',body,ip='127.0.0.2')
        maintain('patna')
        self.assertEqual(self.call('COORDINATOR','/warroom/state')['cells'][0]['status'],'DISPATCH_READY')
        self.call('SANTA','/simulator/trigger',{'action':'RESET_DEMO'},status=401)

    def test_private_receipt_waits_for_the_funded_stop(self):
        wish = self.call("SANTA", "/santa/draw", {"drop_hub_id":"h1", "budget_cap":800})["assignment"]
        self.call("SANTA", "/santa/confirm", {"assignment_id":wish["assignment_id"]})
        route = self.call("RUNNER", "/runner/optimize", {"hub_id":"h1", "vehicle_type":"HATCHBACK"})["route"]
        funded = next(stop for stop in route["stops"] if wish["kit"]["id"] in stop["kit_ids"])
        other = next(stop for stop in route["stops"] if stop != funded)
        lease = self.call("RUNNER", "/runner/claim", route)["lease"]
        args = {"lease_id":lease["id"]}
        self.call("RUNNER", "/runner/pickup", args)
        self.call("RUNNER", "/runner/deliver", {**args, "zone_id":other["zone_id"]})
        self.assertIsNone(self.call("SANTA", "/santa/my-assignment")["assignment"]["receipt"])
        for _ in range(2):
            self.call("RUNNER", "/runner/deliver", {**args, "zone_id":funded["zone_id"]})
        receipt = self.call("SANTA", "/santa/my-assignment")["assignment"]["receipt"]
        self.assertEqual(receipt["kit_id"], wish["kit"]["id"])

    def test_coordinator_log_tracks_worker_and_reset(self):
        def history():
            return self.call('COORDINATOR','/warroom/state')['scenarios']
        self.call('COORDINATOR','/simulator/trigger',{'action':'PRE_FOG_DROPOUT'})
        pending=history()[0]
        self.assertEqual(pending['outcome'],'PENDING')
        self.assertEqual((pending['before']['visibility'],pending['after']['visibility']),(800,40))
        self.assertNotIn('scenarios',self.call('RUNNER','/warroom/state'))
        self.assertNotIn('assignment',pending)
        maintain('patna')
        maintain('patna')
        done=history()[0]
        self.assertEqual(done['outcome'],'RESERVED')
        self.assertTrue(done['hub'])
        self.assertGreaterEqual(done['resolved_at'],done['released_at'])
        self.call('COORDINATOR','/simulator/trigger',{'action':'RESET_DEMO'})
        self.assertEqual(history(),[])

    def test_compare_two_hubs_using_one_snapshot(self):
        p=self.call('RUNNER','/runner/optimize',{
            'vehicle_type':'HATCHBACK','hub_id':'h1',
            'compare_with':{'vehicle_type':'HATCHBACK','hub_id':'h2'}})
        self.assertEqual([p[k]['hub_id'] for k in ('route','alternative')],['h1','h2'])
        self.assertEqual(self.call('COORDINATOR','/warroom/state')['leases'],[])

    def test_evening_reports_require_review_and_do_not_duplicate(self):
        for _ in range(2):
            self.call('COORDINATOR','/simulator/trigger',{'action':'EVENING_REPORTS'})
        state = self.call('COORDINATOR','/warroom/state')
        self.assertEqual(sorted(c['est_people'] for c in state['cells']), [5, 9, 12])
        self.assertTrue(all(c['count']==1 and c['status']=='WATCHLIST' for c in state['cells']))

    def test_next_shift_keeps_stock_and_reports(self):
        trigger=lambda action,status=200:self.call('COORDINATOR','/simulator/trigger',{'action':action},status=status)
        trigger('NEXT_SHIFT',409)
        trigger('CITIZEN_QUORUM')
        trigger('PRE_FOG_DROPOUT')
        maintain('patna')
        before=self.call('COORDINATOR','/warroom/state')
        trigger('NEXT_SHIFT')
        after=self.call('COORDINATOR','/warroom/state')
        for key in ('cells','leases','hubs'):
            self.assertEqual(after[key],before[key])
        self.assertGreater(after['settings']['cutoff_at'],before['settings']['cutoff_at'])
        self.assertEqual(after['scenarios'][0]['action'],'NEXT_SHIFT')
        trigger('NEXT_SHIFT',409)
