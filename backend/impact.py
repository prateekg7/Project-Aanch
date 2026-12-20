"""Public impact counts. Runner keys stay inside the aggregation boundary."""
import hashlib
import time
from functools import lru_cache


def summarize(leases):
    kits = 0
    active = {}
    for route in leases.values():
        kits += sum(len(stop['kit_ids']) for stop in route['stops'] if stop.get('delivered_at'))
        if route['status'] in ('ACTIVE', 'PICKED_UP'):
            key = hashlib.sha256(route['runner_id'].encode()).hexdigest()
            # A picked-up delivery stays open after the reservation expires.
            expiry = 0 if route['status'] == 'PICKED_UP' else route['ttl']
            if key not in active or (active[key] and (not expiry or expiry > active[key])):
                active[key] = expiry
    return {'kits': kits, 'active': active}


def summarize_surge(state):
    """Compact, non-PII city readiness and fog-risk summary for national watch."""
    cfg = state.get('settings', {}).get('dispatch', {})
    hubs = len(state.get('hubs', {}))
    unmet = sum(max(0, z['needed_kits'] - z['covered_kits']) for z in state.get('zones', {}).values())
    pending = sum(c.get('status') == 'WATCHLIST' for c in state.get('cells', {}).values())
    vis = cfg.get('visibility_m')
    threshold = cfg.get('threshold_m', 50)
    forecast=state.get('settings',{}).get('forecast',{})
    return {
        'weather_at': forecast.get('weather',{}).get('fetched_at'),
        'air_at': forecast.get('air',{}).get('fetched_at'),
        'hubs': hubs,
        'unmet_kits': unmet,
        'pending_reports': pending,
        'visibility_m': vis,
        'threshold_m': threshold,
        'cutoff_at': cfg.get('cutoff_at', 0),
        'temp_c': cfg.get('temp_c'),
        'pm25': cfg.get('pm25'),
    }


def surge_watch(database, areas):
    now = int(time.time())
    rows = database.surge_by_area()
    from .watch import merge_weather
    national = database.watch_weather() if hasattr(type(database), "watch_weather") else {}
    items = []
    for area in areas:
        info = summarize_surge({})
        info.update(rows.get(area['id'], {}))
        if area.get('live'):
            merge_weather(info, national.get(area['id']), now)
        # A forecast refresh may stop when operations wind down. Fail closed on old snapshots.
        if area.get('live'):
            for key,fields in [('weather_at',('visibility_m','temp_c','cutoff_at')),('air_at',('pm25',))]:
                fetched=info.pop(key,None)
                if not fetched or not 0 <= now-fetched < 7200:
                    for field in fields:
                        info[field]=None
        vis = info.get('visibility_m')
        threshold = info.get('threshold_m', 50)
        cutoff = info.get('cutoff_at') or 0
        fog_risk = (vis is not None and vis < threshold) or (0 < cutoff - now <= 6 * 3600 and vis is not None)
        zero_hub_gap = info.get('hubs', 0) == 0 and (info.get('unmet_kits', 0) > 0 or info.get('pending_reports', 0) > 0)
        items.append({
            'id': area['id'],
            'name': area['name'],
            'state': area['state'],
            'sample': bool(area.get('sample')),
            'registered': area['id'] in rows,
            **info,
            'fog_risk': bool(fog_risk),
            'zero_hub_gap': bool(zero_hub_gap),
            'surge': bool(fog_risk or zero_hub_gap),
        })
    items.sort(key=lambda r: (not r['surge'], not r['fog_risk'], not r['zero_hub_gap'], -r['unmet_kits'], r['name']))
    return {'cities': items}


@lru_cache(maxsize=2)
def snapshots(database, minute):
    return database.impact_by_area()


def public_counts(database, areas):
    now = int(time.time())
    cities = {a['id'] for a in areas if a.get('live') and not a.get('sample')}
    rows = snapshots(database, now // 60) if cities else {}
    people = set()
    kits = 0
    for city in cities.intersection(rows):
        row = rows[city]
        kits += row['kits']
        people.update(key for key, expiry in row['active'].items() if not expiry or expiry > now)
    return {'kits': kits, 'volunteers': len(people), 'cities': len(cities)}
