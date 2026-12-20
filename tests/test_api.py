import json
import os
import unittest
from unittest.mock import patch
from backend.api import handler


def request(path, method='GET', headers=None, body=None, claims=None):
    context = {'http': {'method':method, 'sourceIp':'127.0.0.1'}}
    if claims:
        context['authorizer'] = {'jwt': {'claims':claims}}
    return handler({'rawPath':path, 'requestContext':context,'headers':headers or {},
                    'body':json.dumps(body) if body is not None else None}, None)


class BoundaryTest(unittest.TestCase):
    def test_forged_demo_headers_refused_in_production(self):
        with patch.dict(os.environ, ENABLE_DEMO_AUTH='false'):
            self.assertEqual(request('/warroom/state', headers={'x-demo-role':'COORDINATOR'})['statusCode'], 401)

    def test_santa_cannot_view_precise_coordinates(self):
        response = request('/warroom/state', claims={'sub':'a','cognito:groups':'[SANTA]'})
        self.assertEqual(response['statusCode'], 403)

    def test_internal_routes_unreachable(self):
        self.assertEqual(request('/internal/sweep','POST',claims={'sub':'a','cognito:groups':'[COORDINATOR]'})['statusCode'],404)

    def test_public_registry_omits_internal_locations(self):
        response = request('/areas')
        areas=json.loads(response['body'])['areas']
        self.assertGreaterEqual(len({a['state'] for a in areas}),2)
        self.assertNotIn('zones',areas[0])

    def test_wrong_method(self):
        self.assertEqual(request('/runner/claim')['statusCode'],405)

    def test_private_history_needs_gateway_claims_even_in_demo(self):
        with patch.dict(os.environ, ENABLE_DEMO_AUTH='true'):
            res = request('/citizen/reports','POST',headers={'x-demo-role':'MEMBER'},
                          body={'action':'history','owner':'fake'})
            self.assertEqual(res['statusCode'],401)

    def test_similar_role_name_cannot_grant_runner_access(self):
        res = request('/warroom/state',claims={'sub':'a','cognito:groups':'[RUNNER-APPLICANT]'})
        self.assertEqual(res['statusCode'],403)

    def test_preflight_returns_no_data_and_requires_no_login(self):
        for path in ('/areas','/citizen/reports','/warroom/state'):
            self.assertEqual(request(path,'OPTIONS'),{'statusCode':204,'body':''})
