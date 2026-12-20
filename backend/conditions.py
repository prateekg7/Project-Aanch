"""City forecasts. Cache each provider independently in the area transaction."""
import math
import os
from threading import Lock
from functools import lru_cache

from concurrent.futures import ThreadPoolExecutor
from .cloud_telemetry import fetch, FETCH_ERRORS

WEATHER = "https://api.open-meteo.com/v1/forecast"
AIR = "https://air-quality-api.open-meteo.com/v1/air-quality"
FIELDS = {
    WEATHER: {"visibility": (0, 200000), "temperature_2m": (-90, 65),
              "apparent_temperature": (-120, 90)},
    AIR: {"pm2_5": (0, 10000)},
}
HOUR = 3600


def forecast(area, url, now):
    fields = FIELDS[url]
    data = fetch(url, dict(latitude=area["lat"], longitude=area["lng"], forecast_hours=24,
                           hourly=",".join(fields), timeformat="unixtime"))["hourly"]
    times = data["time"]
    if not 1 <= len(times) <= 24 or not times[0] <= now < times[0]+HOUR:
        raise ValueError("Outdated forecast")
    rows = []
    for i, timestamp in enumerate(times):
        if type(timestamp) is not int or timestamp != times[0]+i*HOUR:
            raise ValueError("Non-contiguous forecast")
        row = {"time": timestamp}
        for name, (low, high) in fields.items():
            series = data.get(name)
            value = series[i] if isinstance(series, list) and i < len(series) else None
            if type(value) in (int, float) and low <= value <= high and math.isfinite(value):
                row[name] = value
        rows.append(row)
    if (url == WEATHER and "visibility" not in rows[0]) or len(rows[0]) == 1:
        raise ValueError("No current data")
    return {"fetched_at": now, "rows": rows}


@lru_cache(maxsize=256)
def city_lock(area_id):
    return Lock()


def refresh(area, transaction):
    with city_lock(area["id"]):
        _refresh(area, transaction)


def due(cache, now):
    names = ["weather", "air"]
    if os.getenv("OPENAQ_API_KEY"):
        names.append("stations")
    return [name for name in names if now >= cache.get(name,{}).get("retry_at",0)]


def station_batch(area, now):
    from .service import store
    from .cloud_telemetry import stations
    if os.getenv('TABLE_NAME') and not store().reserve_air_budget(now):
        return None
    return stations(area,now)


def _refresh(area, transaction):
    """Lease refreshes across processes. Never hold a database lock during network I/O."""
    def claim(s, now):
        cache = s["settings"].setdefault("forecast", {})
        pending = []
        for name in due(cache,now):
            part = cache.setdefault(name, {})
            part["retry_at"] = now + 2400
            pending.append(name)
        return pending, now

    pending, started = transaction(area["id"], claim)
    if not pending:
        return
    results = {}
    with ThreadPoolExecutor(max_workers=3) as pool:
        jobs = {name: pool.submit(station_batch, area, started) if name=="stations" else
                pool.submit(forecast, area, WEATHER if name == "weather" else AIR, started)
                for name in pending}
        for name, job in jobs.items():
            try:
                results[name] = job.result()
            except FETCH_ERRORS + (AttributeError, OverflowError) as error:
                print("Forecast unavailable", area["id"], name, type(error).__name__)

    def save(s, now):
        for name, result in results.items():
            part = s["settings"]["forecast"][name]
            if part["retry_at"] == started + 2400:
                if name=="stations":
                    if result is None:
                        part["retry_at"] = started + 90
                        continue
                    valid=[r for r in result if all(type(r[k]) in (int,float) and lo<=r[k]<=hi for k,lo,hi in
                           (("lat",-90,90),("lng",-180,180),("observed_at",started-21600,started),("aqi",0,500)))]
                    if valid:
                        s["settings"]["dispatch"]["stations"]=valid[:100]
                    part["retry_at"]=started+HOUR
                else:
                    part.update(result, retry_at=started + HOUR)
        project(s, now)
    transaction(area["id"], save)


def current(part, now):
    if now >= part.get("fetched_at", 0) + 2*HOUR:
        return []
    return [row for row in part.get("rows", []) if row["time"]+HOUR > now]


def project(s, now):
    """Roll the forecast forward even between provider refreshes and on policy edits."""
    from .domain import telemetry
    cfg = s["settings"]["dispatch"]
    cache = s["settings"].get("forecast", {})
    weather = current(cache.get("weather", {}), now)
    air = current(cache.get("air", {}), now)
    vis = weather[0].get("visibility") if weather else None
    cfg.update(temp_c=weather[0].get("temperature_2m") if weather else None,
               pm25=air[0].get("pm2_5") if air else None, visibility_m=vis,
               source="CITY_FORECAST" if vis is not None else "VISIBILITY_UNAVAILABLE")
    if vis is None:
        return
    cutoff = weather[-1]["time"] + HOUR
    for row in weather:
        if "visibility" not in row or row["visibility"] < cfg["threshold_m"]:
            cutoff = row["time"]
            break
    telemetry(s, {"cutoff_at": cutoff})


def public(s, now):
    cache = s["settings"].get("forecast", {})
    weather, air = (cache.get(name, {}) for name in ("weather", "air"))
    rows = {}
    for part in (weather, air):
        for row in current(part, now):
            rows.setdefault(row["time"], {}).update(row)
    from .scoring import distance
    center = s.get("meta",{}).get("area")
    stations = []
    for row in s["settings"]["dispatch"].get("stations",[]):
        if "station_id" not in row or not 0 <= now-row["observed_at"] <= 21600:
            continue
        item = {key:row[key] for key in ("station_id","name","provider","observed_at","pm25")}
        if center:
            item["distance_km"] = round(distance(center,row),1)
        stations.append(item)
    return dict(stations=stations,hours=[rows[t] for t in sorted(rows)[:12]],
                weather_at=weather.get("fetched_at"), air_at=air.get("fetched_at"),
                threshold_m=s["settings"]["dispatch"]["threshold_m"])
