"""Judge controls use the production commands against explicitly marked sample areas."""
import time
from concurrent.futures import ThreadPoolExecutor
from contextvars import copy_context
from uuid import uuid4
from .areas import registry
from .citizen import act as report
from .scenario_history import snapshot, record
from .domain_common import DomainError
from .seed import seed
from .service import invoke, transaction


def race(area, config):
    proposal = invoke(area, '/runner/optimize', {'hub_id':config['hubs'][0]['id'],
                      'vehicle_type':'TWO_WHEELER'}, 'RUNNER', 'race-planner')['route']
    if not proposal['kit_ids']:
        raise DomainError(409,'No bundle available for the race. Reset the sample area.')
    race_id = uuid4().hex

    def claim(i):
        try:
            invoke(area,'/runner/claim',proposal,'RUNNER',f'race-{race_id}-{i}')
            return 'claimed'
        except DomainError as error:
            if error.status != 409:
                raise
            return 'rerouted' if error.details.get('alternative_stop') else 'declined'
    with ThreadPoolExecutor(max_workers=20) as pool:
        tasks = [pool.submit(copy_context().run, claim, i) for i in range(20)]
        results = [task.result() for task in tasks]
    claimed, rerouted, declined = (results.count(k) for k in ('claimed','rerouted','declined'))
    return {'claimed':claimed,'rerouted':rerouted,'declined':declined,
            'message':f'{claimed} claimed · {rerouted} offered another stop · {declined} declined.'}


def simulate(area, action):
    config = registry().get(area)
    if not config or config.get('sample') is not True:
        raise DomainError(403,'Choose a sample area to run a scenario.')
    def observe(result, assignment=None, cell=None):
        transaction(area, lambda s, now: record(s, now, action, before, result['message'], assignment, cell))
        return result

    if action in ('CIRCLE_DRAW', 'CONCURRENT_CLAIMS', 'PRE_FOG_DROPOUT', 'CITIZEN_QUORUM'):
        before = transaction(area, lambda s, now: snapshot(s))
    if action == 'CIRCLE_DRAW':
        result = invoke(area,'/internal/circle',{})
        return observe({**result,'message':f"{result['matched']} private matches, including {result['open_air_matches']} open-air kits."})
    if action == 'PRE_FOG_DROPOUT':
        user = f'scenario-{uuid4().hex}'
        assignment = invoke(area,'/santa/draw',{'budget_cap':800},'SANTA',user)['assignment']
        invoke(area,'/internal/telemetry',{'visibility_m':40,'cutoff_at':int(time.time()),'source':'SIMULATED'})
        invoke(area,'/santa/dropout',{'assignment_id':assignment['assignment_id']},'SANTA',user)
        return observe({'message':'Visibility set to 40 m. Pledge recovery queued. Check the hub reservation and pickup policy.'}, assignment=assignment['assignment_id'])
    if action == 'CONCURRENT_CLAIMS':
        return observe(race(area,config))
    if action == 'EVENING_REPORTS':
        def evening(state, now):
            previous = snapshot(state)
            # Stable reporter IDs keep repeated clicks from manufacturing a quorum.
            for i, (dx, dy, exposure, count) in enumerate((
                    (-.004, .006, 'OPEN_AIR', 9), (.006, -.004, 'TENT', 5),
                    (.001, .003, 'RAIN_BASERA', 12))):
                payload = dict(lat=config['lat']+dy, lng=config['lng']+dx,
                               exposure_type=exposure, est_people=count)
                report(state, '/citizen/pin', payload, f'evening-{i}', now)
            message = 'Evening sample loaded. Review the three locations in Citizen verification.'
            record(state, now, action, previous, message)
            return {'message': message}
        return transaction(area, evening)
    if action == 'CITIZEN_QUORUM':
        target = config['zones'][0]
        cell = None
        for suffix in ('a','b'):
            cell = invoke(area,'/citizen/pin',{'lat':target['lat'],'lng':target['lng'],'est_people':4,
                          'exposure_type':'OPEN_AIR'},'CITIZEN',f'scenario-citizen-{suffix}')['cell']
        return observe({'message':f"{cell['count']} independent reports in the cell. Promotion is processed asynchronously."}, cell=cell["id"])
    if action == 'NEXT_SHIFT':
        def next_shift(state, now):
            dispatch = state['settings']['dispatch']
            if now < dispatch['cutoff_at']:
                raise DomainError(409, 'The current shift has not reached its cutoff.')
            previous = snapshot(state)
            dispatch.update(cutoff_at=now+5100, visibility_m=800, source='SIMULATED')
            message = 'New 85-minute sample shift started. Existing records retained.'
            record(state, now, action, previous, message)
            return {'message':message}
        return transaction(area, next_shift)
    if action == 'RESET_DEMO':
        def reset(snapshot,now):
            snapshot.clear()
            snapshot.update(seed(config,now))
            return {'message':'Sample area restored.'}
        return transaction(area,reset)
    raise DomainError(400,'Unknown simulation.')


