import unittest
from unittest.mock import Mock, patch
from backend.impact import surge_watch
from backend.watch import refresh_watch, snapshot
from backend.journal import batches, start, finish


class NationalWatch(unittest.TestCase):
    def test_all_cities_even_without_operations(self):
        class DB:
            def surge_by_area(self):
                return {}

            def watch_weather(self):
                return {'a': snapshot({'hourly':dict(time=[0,3600], visibility=[900,25],
                                                     temperature_2m=[6,4])}, 200)}

        areas = [dict(id=k, name=k, state='State', live=True) for k in 'ab']
        with patch('backend.impact.time.time',return_value=300):
            a,b = surge_watch(DB(),areas)['cities']
            self.assertTrue(a['fog_risk'])
            self.assertFalse(b['surge'])
            self.assertIsNone(b['visibility_m'])
        with patch('backend.impact.time.time',return_value=7400):
            self.assertFalse(any(c['surge'] for c in surge_watch(DB(),areas)['cities']))

    @patch('backend.watch.time.time',return_value=100)
    @patch('backend.watch.fetch')
    def test_bad_location_does_not_shift_results(self, fetch, clock):
        db = Mock()
        fetch.return_value = [{}, {'location_id':1,'hourly':dict(time=[0],visibility=[100],temperature_2m=[0])}]
        self.assertEqual(refresh_watch(db,[dict(id=k,lat=1,lng=2,live=True) for k in 'ab']),1)
        self.assertEqual(list(db.save_watch.call_args.args[1]),['b'])


class LargeWrite(unittest.TestCase):
    def test_cursor_recovery_publishes_projections_only_at_end(self):
        db=Mock(table='test')
        db.key.side_effect=lambda a,c,i:{'SK':{'S':i}}
        changes=list(batches([{'Put':{'id':i}} for i in range(250)]))
        totals=[{'Put':{'id':'surge'}}]
        manifest={'Item':{'revision':{'N':'2'}}}
        db.transact.side_effect=[None,None,TimeoutError()]
        def staged(**kwargs):
            writes=db.transact.call_args_list[0].args[0]
            return {'Responses':[{'Item':row['Put']['Item']} for row in writes[1:]]}
        db.client.transact_get_items.side_effect=staged
        with self.assertRaises(TimeoutError):
            start(db,'a',manifest,changes,totals)
        lock=db.transact.call_args_list[1].args[0][0]['Put']['Item']
        self.assertEqual(lock['revision']['N'],'-2')
        self.assertEqual(lock['cursor']['N'],'1')
        db.transact.side_effect=None
        finish(db,'a',lock)
        calls=[call.args[0] for call in db.transact.call_args_list]
        self.assertTrue(all(len(call)<=100 for call in calls))
        self.assertEqual(calls[3][1:],changes[1])
        self.assertEqual(calls[-1][1],totals[0])
        self.assertEqual(calls[-1][0]['Put']['Item'],manifest['Item'])
