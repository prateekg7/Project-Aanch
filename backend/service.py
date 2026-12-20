"""Transactional command boundary shared by HTTP, Streams and scheduled jobs."""
import copy
import random
import time
from functools import lru_cache

from .areas import registry
from .domain_common import DomainError
from .seed import seed
from .storage import configured_store, Conflict


@lru_cache(maxsize=1)
def store():
    return configured_store()


def list_areas():
    return list(registry().values())


def transaction(area_id, operation):
    config = registry().get(area_id)
    if not config:
        raise DomainError(404, 'Unknown operating area')
    for attempt in range(10):
        try:
            db = store()
            scoped = config.get('live') and hasattr(db, 'begin')
            if scoped:
                version, before, after = db.begin(area_id)
            else:
                version, before = db.read(area_id)
                after = copy.deepcopy(before)
            now = int(time.time())
            if not version:
                store().commit(area_id, 0, {}, seed(config, now))
                continue
            if bool(after["meta"].get("live")) != bool(config.get("live")):
                raise DomainError(409, "Use a separate database for training and live operations.")
            try:
                if config.get("live"):
                    from .conditions import project
                    project(after, now)
                response = operation(after, now)
            finally:
                # Validate rejected decisions too (e.g. a concurrent approval).
                if scoped:
                    db.validate(area_id, version, after)
            # Compare the plain mappings so equality checks don't count as domain scans.
            if before != (after.unpack() if hasattr(after, 'unpack') else after):
                store().commit(area_id, version, before, after)
            return response
        except Conflict:
            time.sleep(random.uniform(0, min(.2, .005 * 2**attempt)))
    raise DomainError(409, 'Area changed during this request. Refresh and retry.')


def invoke(area_id, path, body, role='SYSTEM', user='system'):
    from .domain import apply
    config = registry().get(area_id, {})
    if config.get("live") and path in ("/warroom/state", "/santa/draw", "/runner/claim",
                                       "/runner/pickup", "/runner/optimize", "/internal/telemetry"):
        from .conditions import refresh
        refresh(config, transaction)
        if path == "/internal/telemetry":
            return {"source":"CITY_FORECAST"}
    return transaction(area_id, lambda state, now: apply(state, path, body, role, user, now))


def city_conditions(area_id):
    from .conditions import public, refresh
    config = registry().get(area_id)
    if not config or not config.get("live"):
        raise DomainError(404, "Unknown forecast area")
    db=store()
    if hasattr(db,"cached_forecast"):
        cached=db.cached_forecast(config, int(time.time()))
        if cached is not None:
            return cached
    refresh(config, transaction)
    return transaction(area_id, public)
