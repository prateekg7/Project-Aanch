"""Optimistic read sets for dispatch. Lane names and hash are part of the storage format."""
from collections import UserDict
from dataclasses import dataclass
from hashlib import blake2s

from .impact import summarize, summarize_surge

# Separate clocks for each collection, with stripes for high-contention records.
WIDTH = dict(hubs=8, kits=8, leases=8, runner_slots=8, cells=4, pins=4, queued=4,
             pledges=4, santa_slots=4, volunteers=4, outbox=4)
OPTIONAL = {'queued', 'volunteers', 'decisions', 'duty', 'checkins', 'suggestions',
            'entrances', 'exchanges', 'alerts'}
# Many operations read these policies but rarely modify them. Each reader
# validates one copy. Policy writers atomically advance every copy.
SHARED = {'meta', 'settings', 'zones'}
COPIES = 4
PROJECTED = {'settings','leases','pledges','hubs','zones','cells','alerts'}


def lane(name, key):
    width = WIDTH.get(name, 1)
    if width == 1:
        return name
    index = blake2s(str(key).encode(), digest_size=1).digest()[0] % width
    return f'{name}:{index}'


def lanes(name):
    if name not in WIDTH:
        return {name}
    return {f'{name}:{i}' for i in range(WIDTH[name])}


def guards(reads, dirty):
    """Return (clock, increment) pairs for one atomic commit."""
    # Prefer the hub stripe so two routes at different hubs spread reads out.
    primary = min(dirty, default='')
    stripe = (int(primary.split(':')[1]) if ':' in primary else
              blake2s(primary.encode(), digest_size=1).digest()[0]) % COPIES
    for key in sorted(reads | dirty):
        if key not in SHARED:
            yield key, key in dirty
        else:
            for i in range(COPIES) if key in dirty else (stripe,):
                yield key if i == 0 else f'{key}:copy{i}', key in dirty


@dataclass(frozen=True)
class Snapshot:
    epoch: int
    clocks: dict
    migrated: bool


class Records(UserDict):
    """Track both missing keys and scans. Nested edits are detected at commit."""
    def __init__(self, name, data, reads, loader=None):
        self.name, self._data, self.reads = name, data, reads
        self.loader = loader

    @property
    def data(self):
        if self.loader is not None:
            self._data = self.loader(self.name)
            self.loader = None
        return self._data

    def __getitem__(self, key):
        self.reads.add(lane(self.name, key))
        return self.data[key]

    def __contains__(self, key):
        self.reads.add(lane(self.name, key))
        return key in self.data

    def __iter__(self):
        self.reads.update(lanes(self.name))
        return iter(self.data)

    def __len__(self):
        self.reads.update(lanes(self.name))
        return len(self.data)


class WorkingState(dict):
    def __init__(self, state, loader=None):
        self.reads = set()
        self.original = set(state)
        for name in OPTIONAL:
            state.setdefault(name,{})
        super().__init__((name, Records(name, rows, self.reads, loader if name in self.original else None)) for name, rows in state.items())

    def unpack(self):
        # Untouched collections keep matching empty placeholders on both sides.
        # Do not trigger reads or add predicate dependencies during diffing.
        result = {}
        for name, records in self.items():
            rows = records._data if isinstance(records, Records) else records
            if name in self.original or rows:
                result[name] = rows
        return result


def changed(before, after):
    for name in before.keys() | after.keys():
        old, new = before.get(name, {}), after.get(name, {})
        for key in old.keys() | new.keys():
            if old.get(key) != new.get(key):
                yield name, key, new.get(key)


def projections(state, dirty):
    """Recompute only the affected slices. Never overwrite another lane's totals."""
    for name in PROJECTED:
        targets = lanes(name) & dirty
        if not targets:
            continue
        groups = {key:{} for key in targets}
        for key,row in state.get(name, {}).items():
            part = lane(name, key)
            if part in targets:
                groups[part][key] = row
        for part, rows in groups.items():
            result = {}
            if name in ('leases','pledges'):
                result['pending'] = any(v.get('status') == 'ACTIVE' for v in rows.values())
                if name == 'leases' and state.get('meta',{}).get('live'):
                    result['impact'] = summarize(rows)
            elif name == 'settings':
                values = summarize_surge({'settings':rows})
                result['weather'] = {k:v for k,v in values.items() if k not in ('hubs','unmet_kits','pending_reports')}
            else:
                result['operating'] = bool(rows)
                if name != 'alerts':
                    key = {'hubs':'hubs','zones':'unmet_kits','cells':'pending_reports'}[name]
                    result[key] = summarize_surge({name:rows})[key]
            yield part, result


def combine(parts):
    impact, surge, flags = {}, {}, {}
    for key, row in parts.items():
        city = key.split('#',1)[0]
        enabled = flags.setdefault(city,set())
        enabled.update(k for k in ('pending','operating') if row.get(k))
        totals = surge.setdefault(city, dict(hubs=0, pending_reports=0, unmet_kits=0))
        totals.update(row.get('weather',{}))
        for k in ('hubs','pending_reports','unmet_kits'):
            totals[k] += row.get(k,0)
        if 'impact' in row:
            result = impact.setdefault(city, dict(kits=0,active={}))
            result['kits'] += row['impact']['kits']
            for runner, expiry in row['impact']['active'].items():
                old = result['active'].get(runner)
                if old is None or (old and (not expiry or expiry > old)):
                    result['active'][runner] = expiry
    return impact, surge, flags
