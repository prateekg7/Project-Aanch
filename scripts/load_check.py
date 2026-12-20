"""Bounded stress check for a disposable Project Aanch SAM stack in Mumbai."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import json
import math
import re
import subprocess
import threading
import time
import uuid

import boto3
import urllib3

from backend.areas import registry
from backend.domain import apply
from backend.seed import seed
from backend.storage import Conflict, DynamoStore


def wave(label, count, operation):
    gate = threading.Barrier(count, timeout=30)

    def worker(i):
        gate.wait()
        start = time.monotonic()
        result = operation(i)
        return result, (time.monotonic() - start) * 1000

    with ThreadPoolExecutor(count) as pool:
        samples = list(pool.map(worker, range(count)))
    durations = sorted(t for _, t in samples)
    counts = Counter(status for status, _ in samples)
    print(label, count, dict(counts), 'p50/p95/max ms',
          *(round(durations[math.ceil(count * q) - 1]) for q in (.5, .95, 1)), flush=True)
    return counts


def public_traffic(api):
    http = urllib3.PoolManager(maxsize=100, retries=False, timeout=15)
    headers = {'x-area-id': 'delhi', 'Content-Type': 'application/json'}

    def request(path, payload=None):
        try:
            response = http.request('GET' if payload is None else 'POST', api + path,
                                    headers=headers if payload else {},
                                    body=json.dumps(payload) if payload else None,
                                    redirect=False)
            if response.status != 200:
                return response.status
            data = json.loads(response.data)
            if payload:
                return 200 if data.get('ticket') else 'missing ticket'
            key = 'cities' if '?' in path else 'areas'
            return 200 if len(data[key]) == len(registry()) else 'bad city count'
        except (urllib3.exceptions.HTTPError, ValueError) as exc:
            return type(exc).__name__

    for path in ('/areas', '/areas?view=surge'):
        if request(path) != 200:
            raise RuntimeError('Warm-up failed for ' + path)
    errors = 0
    for users in (10, 20, 40, 100):
        time.sleep(3)
        statuses = wave('city reads', users,
                        lambda i: request('/areas?view=surge' if i % 4 == 0 else '/areas'))
        errors += users - statuses[200]
    time.sleep(4)
    # Synthetic locations around Delhi. Never promote them to dispatch.
    def report(i):
        return request('/citizen/pin', dict(lat=28.55 + .006 * i, lng=77.20,
                                            est_people=1, request_id=str(uuid.uuid4())))
    statuses = wave('citizen reports', 20, report)
    return errors + 20 - statuses[200]


def stock_race(table):
    db = DynamoStore(table)
    now = int(time.time())
    area = 'race-' + uuid.uuid4().hex
    config = dict(registry()['delhi'], id=area, zones=[], hubs=[])
    state = seed(config, now)
    state['settings']['dispatch'].update(visibility_m=1200, cutoff_at=now + 7200)
    state['zones']['z'] = dict(id='z', name='Test', lat=28.6, lng=77.2,
                               needed_kits=1, covered_kits=0)
    state['hubs']['h'] = dict(id='h', name='Test', lat=28.6, lng=77.2,
                              available_qty=1, reserved_qty=0, version=1)
    state['kits']['k'] = dict(id='k', zone_id='z', status='OPEN', version=1,
                              items=['blanket'])
    db.commit(area, 0, {}, state)
    version, snapshot = db.read(area)

    def claim(i):
        candidate = db.working_copy(snapshot)
        apply(candidate, '/runner/claim', dict(hub_id='h', vehicle_type='TWO_WHEELER',
              versions={'k': 1}, kit_ids=['k']), 'RUNNER', f'runner-{i}', now)
        try:
            db.commit(area, version, snapshot, candidate)
            return 'won'
        except Conflict:
            return 'conflict'

    counts = wave('same-version DynamoDB claims', 100, claim)
    after = db.read(area)[1]
    hub = after['hubs']['h']
    print('leases', len(after['leases']), 'available', hub['available_qty'],
          'reserved', hub['reserved_qty'])
    if (counts['won'], len(after['leases']), hub['available_qty'], hub['reserved_qty']) != (1, 1, 0, 1):
        raise RuntimeError('Stock invariant failed')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('stack', help='Disposable stack name, aanch-load-<8 hex digits>')
    parser.add_argument('--client', action='store_true', help='Run the frontend retry test only')
    args = parser.parse_args()
    if not re.fullmatch(r'aanch-load-[0-9a-f]{8}', args.stack):
        parser.error('Only a dedicated load-test stack is allowed.')
    boto3.setup_default_session(region_name='ap-south-1')
    cf = boto3.client('cloudformation')
    stack = cf.describe_stacks(StackName=args.stack)['Stacks'][0]
    params = {v['ParameterKey']: v['ParameterValue'] for v in stack['Parameters']}
    if not params['FrontendOrigin'].startswith('http://localhost:'):
        parser.error('Use a disposable stack with a localhost frontend.')
    resources = {r['LogicalResourceId']: r['PhysicalResourceId'] for r in
                 cf.list_stack_resources(StackName=args.stack)['StackResourceSummaries']}
    api = 'https://' + resources['HttpApi'] + '.execute-api.ap-south-1.amazonaws.com'
    if args.client:
        subprocess.run(['node', 'scripts/load_client.mjs', api, str(len(registry()))], check=True)
        return
    errors = public_traffic(api)
    stock_race(resources['ReliefTable'])
    if errors:
        raise SystemExit(f'{errors} unexpected HTTP results')


if __name__ == '__main__':
    main()
