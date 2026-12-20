import unittest
from unittest.mock import Mock, patch

from backend.alerts import subscribe
from backend.areas import registry
from backend.domain import apply
from backend.impact import summarize_surge, surge_watch
from backend.scoring import station_rings
from backend.seed import seed


class NewFeaturesTests(unittest.TestCase):
    def test_alerts_rolls_back_reservation_when_sns_fails(self):
        s = {'meta': {'live': True}}
        sns = Mock()
        sns.create_topic.side_effect = RuntimeError('SNS temporary failure')
        claims = dict(token_use='id', sub='donor', email='ok@example.invalid', email_verified=True)
        body = dict(audience='santa', consent=True)
        with patch.dict('os.environ', TOPIC_PREFIX='test'), \
             patch('backend.alerts.transaction', side_effect=lambda area, fn: fn(s, 100)), \
             patch.dict('sys.modules', {'backend.cloud_events': Mock(client=Mock(return_value=sns), topic_name=Mock(return_value='t'))}):
            with self.assertRaises(RuntimeError):
                subscribe('delhi', claims, body)
        self.assertEqual(s.get('alerts'), {})

    def test_station_rings_and_receipt_hash_and_circle_summary(self):
        now = 1_700_000_000
        with patch.dict('os.environ', INDIA_DEMO='true', LIVE_DATA='false'):
            s = seed(registry()['delhi'], now)
        state = apply(s, '/warroom/state', {}, 'COORDINATOR', 'coord', now)
        self.assertIn('stations', state)
        self.assertTrue(state['stations'])
        self.assertIn('radius_m', state['stations'][0])
        self.assertIn('confidence_pct', state['stations'][0])

        drawn = apply(s, '/santa/draw', {'budget_cap': 800, 'circle_id': 'office-a'}, 'SANTA', 'u1', now)
        aid = drawn['assignment']['assignment_id']
        apply(s, '/santa/confirm', {'assignment_id': aid}, 'SANTA', 'u1', now)
        hub_id = drawn['assignment']['drop_hub_id']
        route = apply(s, '/runner/optimize', {'hub_id': hub_id, 'vehicle_type': 'TWO_WHEELER'}, 'RUNNER', 'r1', now)['route']
        lease = apply(s, '/runner/claim', route, 'RUNNER', 'r1', now)['lease']
        apply(s, '/runner/pickup', {'lease_id': lease['id']}, 'RUNNER', 'r1', now)
        for stop in lease['stops']:
            apply(s, '/runner/deliver', {'lease_id': lease['id'], 'zone_id': stop['zone_id']}, 'RUNNER', 'r1', now)

        mine = apply(s, '/santa/my-assignment', {}, 'SANTA', 'u1', now)
        receipt = mine['assignment']['receipt']
        self.assertIsNotNone(receipt)
        self.assertEqual(len(receipt['receipt_hash']), 16)
        self.assertIn('exposure_type', receipt)
        summary = mine['circle_summary']
        self.assertEqual(summary['circle_id'], 'office-a')
        self.assertEqual(summary['delivered'], 1)
        self.assertEqual(summary['total'], 1)

    def test_live_mode_station_rings_empty_without_monitors(self):
        now = 1_700_000_000
        s = seed(registry()['delhi'], now)
        state = apply(s, '/warroom/state', {}, 'COORDINATOR', 'coord', now)
        self.assertEqual(state['stations'], [])

    def test_surge_watch_flags_fog_and_zero_hub_gaps(self):
        db = Mock()
        db.surge_by_area.return_value = {
            'lucknow': summarize_surge({
                'hubs': {},
                'zones': {'z1': {'needed_kits': 10, 'covered_kits': 0}},
                'cells': {},
                'settings': {'dispatch': {'visibility_m': 30, 'threshold_m': 50, 'cutoff_at': 0, 'temp_c': 6}},
            }),
            'delhi': summarize_surge({
                'hubs': {'h1': {}},
                'zones': {'z1': {'needed_kits': 5, 'covered_kits': 2}},
                'cells': {},
                'settings': {'dispatch': {'visibility_m': 800, 'threshold_m': 50, 'cutoff_at': 9999999999, 'temp_c': 10}},
            }),
        }
        areas = [
            {'id': 'lucknow', 'name': 'Lucknow', 'state': 'Uttar Pradesh'},
            {'id': 'delhi', 'name': 'Delhi', 'state': 'Delhi'},
        ]
        result = surge_watch(db, areas)['cities']
        self.assertEqual(result[0]['id'], 'lucknow')
        self.assertTrue(result[0]['fog_risk'])
        self.assertTrue(result[0]['zero_hub_gap'])
        self.assertTrue(result[0]['surge'])
        self.assertFalse(result[1]['surge'])

    def test_surge_does_not_show_old_weather_or_hide_unmet_need(self):
        db=Mock()
        db.surge_by_area.return_value={'city':dict(hubs=0,unmet_kits=4,pending_reports=0,
            weather_at=100,air_at=100,visibility_m=10,threshold_m=50,temp_c=4,pm25=300)}
        with patch('backend.impact.time.time',return_value=7300):
            city=surge_watch(db,[dict(id='city',name='City',state='State',live=True)])['cities'][0]
        self.assertFalse(city['fog_risk'])
        self.assertTrue(city['zero_hub_gap'])
        self.assertIsNone(city['visibility_m'])
        self.assertIsNone(city['pm25'])

    def test_legacy_receipt_does_not_claim_pin_checks(self):
        from backend.santa import receipt_view
        state=dict(meta=dict(live=True,area=dict(id='city')),kits={'k':dict(zone_id='z')},
                   zones={'z':dict(exposure_type='OPEN_AIR')})
        receipt=receipt_view(state,dict(kit_id='k',receipt={'delivered_at':123}))
        self.assertFalse(receipt['verified_pins'])

    def test_failed_resubscription_preserves_prior_opt_in(self):
        prefs={'runner-donor':{'retry':5}}
        state={'meta':{'live':True},'alerts':prefs}
        sns=Mock()
        sns.create_topic.return_value={'TopicArn':'test'}
        sns.subscribe.side_effect=RuntimeError('failed')
        claims=dict(token_use='id',sub='donor',email='test@example.invalid',email_verified=True)
        with patch.dict('os.environ',TOPIC_PREFIX='test'), patch('backend.alerts.transaction',side_effect=lambda city,fn:fn(state,100)), patch.dict('sys.modules',{'backend.cloud_events':Mock(client=Mock(return_value=sns),topic_name=Mock(return_value='test'))}):
            with self.assertRaises(RuntimeError):
                subscribe('delhi',claims,dict(audience='runner',consent=True))
        self.assertEqual(prefs,{'runner-donor':{'retry':5}})
