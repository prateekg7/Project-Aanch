import copy
import unittest
from collections import OrderedDict
from unittest.mock import Mock, patch

from backend import partitions
from backend.alerts import fog_notice
from backend.storage import Conflict, DynamoStore
from backend.watch import refresh_watch


class PartitionTest(unittest.TestCase):
    def setUp(self):
        self.db = object.__new__(DynamoStore)
        self.db.table = 'test'
        self.db.collections = OrderedDict()
        self.db.encode = lambda value: value
        self.db.transact = Mock()
        self.version = partitions.Snapshot(3, {}, True)
        self.before = {'meta':{'live':True}, 'hubs':{'one':{'available_qty':2}},
                       'leases':{}, 'settings':{}, 'kits':{}}

    def request(self, state):
        self.db.commit('city', self.version, self.before, state)
        return self.db.transact.call_args.args[0]

    def test_independent_duty_and_inventory_do_not_write_common_keys(self):
        duty = self.db.working_copy(self.before)
        duty.setdefault('duty', {})['coordinator'] = {'until':600}
        stock = self.db.working_copy(self.before)
        stock['hubs']['one']['available_qty'] -= 1

        def keys(state):
            return {(r['Put']['Item']['PK']['S'], r['Put']['Item']['SK']['S'])
                    for r in self.request(state) if 'Put' in r}

        left, right = keys(duty), keys(stock)
        self.assertTrue(left and right)
        self.assertFalse(left & right)
        self.assertFalse(any(key=='manifest' for _,key in left | right))

    def test_claims_share_only_the_clocks_for_their_dependencies(self):
        from backend.domain import apply
        # IDs 0 and 1 hash to different stripes. Hold the snapshot fixed for
        # both proposals so a hidden global guard would be detected.
        state = dict(self.before,
                     settings={'dispatch':dict(policy='HOLD',visibility_m=1000,
                                               threshold_m=50,cutoff_at=500)},
                     zones={'z':dict(name='Stop',lat=27,lng=75)},
                     runner_slots={},
                     hubs={i:dict(id=i,lat=27,lng=75,available_qty=1,reserved_qty=0,
                                  version=1) for i in ('0','1')},
                     kits={i:dict(id=i,version=1,zone_id='z',items=['kit'],status='OPEN')
                           for i in ('0','1')})
        self.before = state

        def claim(key, runner, route):
            work = self.db.working_copy(state)
            request = dict(hub_id=key,vehicle_type='TWO_WHEELER',
                           versions={key:1},kit_ids=[key])
            with patch('backend.runner.identifier',return_value=route):
                apply(work,'/runner/claim',request,'RUNNER',runner,100)
            writes = self.request(work)
            return {item['SK']['S'] for w in writes for op in w.values()
                    if (item:=op.get('Key',op.get('Item')))['PK']['S']=='AREA#city#_meta'}

        first = claim('0','0','0')
        other = claim('1','1','1')
        self.assertTrue(first.isdisjoint(other))
        self.assertIn(partitions.lane('kits','0'),first & claim('0','1','1'))
        self.assertIn(partitions.lane('runner_slots','0'),first & claim('1','0','1'))

    def test_policy_edit_invalidates_every_dispatch_reader(self):
        readers = set()
        for i in range(partitions.COPIES):
            guards = dict(partitions.guards({'settings'}, {f'hubs:{i}'}))
            read, = [k for k,v in guards.items() if not v]
            readers.add(read)
        self.assertEqual(len(readers), partitions.COPIES)
        writes = dict(partitions.guards(set(), {'settings'}))
        self.assertEqual(readers, set(writes))
        self.assertTrue(all(writes.values()))

    def test_scan_includes_missing_rows_while_lookup_has_one_clock(self):
        state = self.db.working_copy(self.before)
        self.assertIsNone(state['hubs'].get('two'))
        self.assertEqual(state.reads, {partitions.lane('hubs','two')})
        self.assertFalse(any(state['leases'].values()))
        self.assertTrue(partitions.lanes('leases') <= state.reads)
        state['duty']['test'] = {}
        checks = [r['ConditionCheck'] for r in self.request(state) if 'ConditionCheck' in r]
        self.assertEqual({c['Key']['SK']['S'] for c in checks},state.reads)
        self.assertTrue(all(c['ConditionExpression']=='attribute_not_exists(PK)' for c in checks))

    def test_lazy_read_skips_kits_and_rejects_changed_policy(self):
        self.db.snapshot_header = Mock(return_value=(self.version,set(self.before)))
        self.db.read_collection = Mock(side_effect=lambda area,name:(name,self.before[name]))
        version,before,state = self.db.begin('city')
        state['settings'].get('dispatch')
        self.assertEqual(before,state.unpack())
        self.db.read_collection.assert_called_once_with('city','settings')
        self.db.snapshot_header.return_value = (partitions.Snapshot(3,{'kits:0':4},True),set())
        self.db.validate('city',version,state)
        self.db.snapshot_header.return_value = (partitions.Snapshot(3,{'settings':1},True),set())
        with self.assertRaises(Conflict):
            self.db.validate('city',version,state)

    def test_rollup_replaces_only_one_slice(self):
        rows = copy.deepcopy(self.before)
        rows['leases'] = {'first':dict(status='ACTIVE',ttl=60,runner_id='a',stops=[]),
                          'next':dict(status='PICKED_UP',runner_id='a',stops=[])}
        slices = {'city#'+k:v for k,v in partitions.projections(rows,
                  partitions.lanes('leases') | partitions.lanes('hubs'))}
        impact,surge,flags = partitions.combine(slices)
        self.assertEqual(list(impact['city']['active'].values()),[0])
        self.assertEqual(surge['city']['hubs'],1)
        self.assertEqual(flags['city'],{'operating','pending'})
        rows['leases']['first'].update(status='DELIVERED',stops=[dict(delivered_at=1,kit_ids=['k'])])
        for key,value in partitions.projections(rows,{partitions.lane('leases','first')}):
            slices['city#'+key] = value
        impact,surge,flags = partitions.combine(slices)
        self.assertEqual(impact['city']['kits'],1)
        self.assertEqual(flags['city'],{'operating'})

    def test_bulk_reservation_fences_all_partitions(self):
        state = self.db.working_copy(self.before)
        for i in range(200):
            state['kits'][str(i)] = {'qty':1}
        with patch('backend.journal.start') as start:
            self.db.commit('city', self.version, self.before, state)
        checks = start.call_args.args[-1]
        keys = {c['Put']['Item']['SK']['S'] for c in checks}
        self.assertTrue(partitions.lanes('kits') | partitions.lanes('hubs') <= keys)
        self.assertIn('duty',keys)
        self.assertLessEqual(len(checks)+13,100)


class ReliabilityTest(unittest.TestCase):
    def test_delayed_publish_failure_does_not_undo_newer_notice(self):
        data={'alerts':{'runner-a':{}},'settings':{'dispatch':{'visibility_m':None}},
              'meta':{'area':{'name':'City'}}}
        def publish(*args):
            data['alerts']['notice']={'request':'newer'}
            raise TimeoutError()
        with patch('backend.alerts.transaction',side_effect=lambda _,fn:fn(data,100)):
            with self.assertRaises(TimeoutError):
                fog_notice('test',publish)
        self.assertEqual(data['alerts']['notice'],{'request':'newer'})

    def test_partial_watch_retains_only_unexpired_forecasts(self):
        db=Mock()
        db.watch_weather.return_value={'a':{'at':9000}, 'b':{'at':100}}
        with patch('backend.watch.time.time',return_value=10000), patch('backend.watch.fetch',
                return_value=[{},{},{'hourly':{'time':[7200],'temperature_2m':[0],'visibility':[20]}}]):
            self.assertEqual(refresh_watch(db,[dict(id=k,live=True,lat=1,lng=1) for k in 'abc']),1)
        self.assertEqual(set(db.save_watch.call_args.args[1]),{'a','c'})
