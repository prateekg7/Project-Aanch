import json
import os
import unittest
from unittest.mock import patch

from backend import judge


class JudgeModeTests(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, ENABLE_DEMO_AUTH='true', INDIA_DEMO='true',
                         LIVE_DATA='false', JUDGE_TABLE='test', TABLE_NAME='')
        env.start()
        self.addCleanup(env.stop)

    def call(self, method='GET', path='/areas', sid=''):
        return judge.handler({
            'rawPath': path, 'headers': {'x-judge-session': sid},
            'requestContext': {'http': {'method': method}},
        }, None)

    def test_preflight_has_no_session_or_data(self):
        self.assertEqual(self.call('OPTIONS')['statusCode'], 204)
        self.assertEqual(self.call()['statusCode'], 403)
        self.assertEqual(self.call(sid='bad')['statusCode'], 403)
        result = self.call(sid='f' * 32)
        self.assertEqual(result['statusCode'], 200)
        cities = json.loads(result['body'])['areas']
        self.assertTrue(cities and all(a['sample'] and not a.get('live') for a in cities))
        self.assertIsNone(judge.session.get(None))

    def test_no_notifications_or_member_history(self):
        for path in ('/alerts', '/citizen/reports'):
            self.assertEqual(self.call('POST', path, '1' * 32)['statusCode'], 403)

    def test_reject_production_configuration(self):
        for params in ({'LIVE_DATA': 'true'}, {'TABLE_NAME': 'other'}, {'JUDGE_TABLE': ''},
                       {'ENABLE_DEMO_AUTH': 'false'}):
            with patch.dict(os.environ, params), self.assertRaises(RuntimeError):
                self.call(sid='a' * 32)

    def test_session_context_is_reset_even_on_failure(self):
        with patch.object(judge.api, 'handler', side_effect=RuntimeError), self.assertRaises(RuntimeError):
            self.call(sid='a' * 32)
        self.assertIsNone(judge.session.get(None))
