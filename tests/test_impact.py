import unittest
from unittest.mock import Mock, patch

from backend.impact import public_counts, summarize


class ImpactTests(unittest.TestCase):
    def test_partial_delivery_and_cross_city_deduplication(self):
        db = Mock()
        db.impact_by_area.return_value = {
            'a': summarize({
                'one': dict(status='PICKED_UP', runner_id='private', ttl=1,
                            stops=[dict(kit_ids=['a','b'], delivered_at=77),dict(kit_ids=['c'])]),
                'two': dict(status='ACTIVE', runner_id='expired', ttl=100, stops=[]),
                'three': dict(status='RELEASED', runner_id='released', stops=[]),
            }),
            'b': summarize({
                'four': dict(status='ACTIVE', runner_id='private', ttl=201, stops=[]),
                'five': dict(status='DELIVERED', runner_id='done',
                             stops=[dict(kit_ids=['d'], delivered_at=89)]),
                'six': dict(status='ACTIVE', runner_id='new', ttl=110, stops=[]),
            }),
            'demo': dict(kits=200, active={'training':0})
        }
        cities = [dict(id='a',live=True),dict(id='b',live=True),dict(id='demo',sample=True)]
        with patch('backend.impact.time.time', return_value=100):
            self.assertEqual(public_counts(db,cities),dict(kits=3,volunteers=2,cities=2))
        with patch('backend.impact.time.time', return_value=111):
            self.assertEqual(public_counts(db,cities),dict(kits=3,volunteers=1,cities=2))
        db.impact_by_area.assert_called_once()

    def test_no_activity_returns_zero(self):
        db = Mock()
        db.impact_by_area.return_value = {}
        self.assertEqual(public_counts(db,[dict(id='delhi',live=True)]),
                         dict(kits=0,volunteers=0,cities=1))
