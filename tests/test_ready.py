import unittest
from unittest.mock import Mock,patch
from backend.api import identity
from backend.domain_common import DomainError
from backend.exchange import act,match,view
from backend.scoring import zone_view
from backend.tickets import verify
from backend.storage import DynamoStore
from backend.alerts import subscribe


class Ready(unittest.TestCase):
    def test_verified_self_service_is_only_for_giving(self):
        claims={'sub':'a','email_verified':'true','token_use':'id'}
        context={'authorizer':{'jwt':{'claims':claims}}}
        self.assertEqual(identity(context,{},'SANTA'),('SANTA','a'))
        with self.assertRaises(DomainError):
            identity(context,{},'COORDINATOR')
        claims['email_verified']=False
        with self.assertRaises(DomainError):
            identity(context,{},'SANTA')

    def test_email_is_from_identity_and_rate_limited(self):
        s={'meta':{'live':True}}
        sns=Mock()
        sns.create_topic.return_value={'TopicArn':'topic'}
        claims=dict(token_use='id',sub='donor',email='verified@example.invalid',email_verified=True)
        body=dict(audience='santa',consent=True,email='other@example.invalid')
        with patch.dict('os.environ',TOPIC_PREFIX='test'),patch('backend.alerts.transaction',side_effect=lambda area,fn:fn(s,20)),patch.dict('sys.modules',{'backend.cloud_events':Mock(client=Mock(return_value=sns),topic_name=Mock(return_value='topic'))}):
            subscribe('delhi',claims,body)
            self.assertEqual(sns.subscribe.call_args.kwargs['Endpoint'],claims['email'])
            with self.assertRaises(DomainError):
                subscribe('delhi',claims,body)
            self.assertEqual(sns.subscribe.call_count,1)

    def test_exchange_late_departure_and_private_wishes(self):
        s={}
        code=act(s,dict(action='create',name='A',budget=500),'A')['circles'][0]['code']
        for name in 'BCDE':
            act(s,dict(action='join',name=name,code=code),name)
        act(s,dict(action='save',code=code,revision=5,wish='secret',skip=['B']),'A')
        self.assertNotIn('secret',str(view(s,'B')))
        act(s,dict(action='draw',code=code,revision=6),'A')
        results=[view(s,x)[0]['recipient'] for x in 'ABCDE']
        self.assertEqual(len({r['name'] for r in results}),5)
        self.assertEqual(sum(r['wish']=='secret' for r in results),1)
        self.assertNotEqual(results[1]['name'],'A')
        self.assertNotEqual(results[0]['name'],'B')
        self.assertFalse(view(s,'stranger'))
        act(s,dict(action='leave',code=code,revision=7),'C')
        self.assertEqual({view(s,x)[0]['recipient']['name'] for x in 'ABDE'},set('ABDE'))
        self.assertEqual(match({'a':{'skip':['b']},'b':{'skip':[]}},{}),{})

    def test_lockout(self):
        ticket={'pin':'0123'}
        for _ in range(5):
            self.assertFalse(verify(ticket,'9999',50))
        with self.assertRaises(DomainError):
            verify(ticket,'0123',51)
        self.assertTrue(verify(ticket,'0123',651))

    def test_live_fusion_ignores_future_far_and_stale(self):
        now=100000
        zone=dict(id='a',lat=28,lng=77,needed_kits=1,covered_kits=0,exposure_type='OPEN_AIR')
        rows=[]
        s=dict(meta={'live':True},settings={'dispatch':dict(stations=rows)},kits={})
        base=zone_view(s,zone,now)
        for km,hours in [(26,0),(1,-1),(1,7)]:
            rows.append(dict(distance_km=km,observed_at=now-hours*3600,aqi=450))
        self.assertEqual(zone_view(s,zone,now),base)
        rows.append(dict(distance_km=1,observed_at=now,aqi=350))
        near=zone_view(s,zone,now)
        self.assertEqual(near['aqi_est'],350)
        self.assertGreater(near['urgency_score'],base['urgency_score'])
        rows.append(dict(distance_km=8,observed_at=now-3600,aqi=100))
        self.assertTrue(300<zone_view(s,zone,now)['aqi_est']<350)

    def test_schedule_filters(self):
        db=object.__new__(DynamoStore)
        db.table='test'
        db.client=Mock()
        db.client.batch_get_item.return_value={'Responses':{'test':[
            {'PK':{'S':'AREA#city#_meta'},'pending':{'BOOL':False},'operating':{'BOOL':True}}]}}
        self.assertEqual(db.scheduled_ids(['city'],'sweep'),set())
        self.assertEqual(db.scheduled_ids(['city'],'telemetry'),{'city'})
