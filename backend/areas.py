"""Operator-managed relief areas. All public area metadata comes from this registry."""
import json
import math
import os
import re
from functools import lru_cache
from pathlib import Path


def coordinate(point):
    for field, limit in (('lat', 90), ('lng', 180)):
        value = point[field]
        if type(value) not in (int, float) or not math.isfinite(value) or abs(value) > limit:
            raise ValueError(f'Invalid {field} in relief area configuration')


@lru_cache(maxsize=8)
def load_registry(path, include_samples=False):
    entries = json.loads(Path(path).read_text(encoding='utf-8'))
    if include_samples:
        from .sample_areas import sample_areas
        entries.extend(sample_areas())
    result = {}
    for area in entries:
        coordinate(area)
        if not re.fullmatch(r'[a-z0-9-]{1,48}', area['id']) or area['id'] in result:
            raise ValueError('Area IDs must be unique lowercase slugs')
        for field in ('name', 'state'):
            if not isinstance(area[field], str) or not area[field].strip():
                raise ValueError(f'Missing area {field}')
        for collection in ('zones', 'hubs'):
            if not area[collection] or len({row['id'] for row in area[collection]}) != len(area[collection]):
                raise ValueError(f'Each area needs uniquely identified {collection}')
            for row in area[collection]:
                coordinate(row)
                if not row.get('name'):
                    raise ValueError('Missing site name')
                for key in (('available_qty',) if collection == 'hubs' else ('needed_kits','covered_kits')):
                    if type(row.get(key)) is not int or row[key] < 0:
                        raise ValueError(f'Invalid {key}')
                if collection == 'zones' and row['exposure_type'] not in ('OPEN_AIR','RAIN_BASERA','TENT'):
                    raise ValueError('Unknown exposure type')
        result[area['id']] = area
    return result


def live_enabled():
    mode = os.getenv("LIVE_DATA")
    if mode is None:
        return os.getenv("INDIA_DEMO") != "true"
    if mode.lower() not in ("true", "false"):
        raise ValueError("LIVE_DATA must be true or false")
    return mode.lower()=="true"


def registry():
    custom = os.environ.get('AREA_CONFIG')
    bundled = str(Path(__file__).parent / 'config' / 'areas.json')
    if live_enabled():
        return live_registry(custom or bundled, not custom)
    return load_registry(custom or bundled, not custom and os.getenv("INDIA_DEMO") == "true")


@lru_cache(maxsize=4)
def live_registry(path, bundled):
    """Reuse city centres only. Operational records come from partners or reports."""
    cities = {}
    for key, area in load_registry(path, bundled).items():
        if area.get("sample"):
            city = {k:area[k] for k in ("id","name","state","lat","lng","aliases") if k in area}
            city.update(zones=[], hubs=[])
        else:
            city = dict(area)
        cities[key] = dict(city, live=True)
    return cities
