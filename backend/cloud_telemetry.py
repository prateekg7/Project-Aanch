"""Area-centred Open-Meteo forecasts and dated OpenAQ PM2.5 measurements."""
import json
import math
import os
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from http.client import HTTPException
from urllib.parse import urlencode
from urllib.request import Request, urlopen

FETCH_ERRORS = (OSError, HTTPException, ValueError, KeyError, TypeError, IndexError)


def fetch(url, parameters, headers=None):
    req = Request(url + "?" + urlencode(parameters), headers=headers or {})
    with urlopen(req, timeout=2.5 if headers else 4) as response:
        return json.load(response)


def weather(area, threshold, now):
    values = fetch("https://api.open-meteo.com/v1/forecast", {
        "latitude": area["lat"], "longitude": area["lng"], "forecast_hours": 24,
        "hourly": "visibility,temperature_2m,apparent_temperature,dew_point_2m", "timeformat": "unixtime"
    })["hourly"]
    times, visibility = values["time"], values["visibility"]
    if not (len(times) == len(visibility) and times[0] <= now < times[0] + 3600
            and all(v is not None and math.isfinite(v) and v >= 0 for v in visibility)):
        raise ValueError("Incomplete visibility forecast")
    cutoff = next((max(now, t) for t, v in zip(times, visibility) if v < threshold), times[-1])
    result = {"visibility_m": round(visibility[0]), "cutoff_at": cutoff}
    temperatures = []
    for name in ("temperature_2m", "apparent_temperature", "dew_point_2m"):
        samples = values.get(name)
        if not isinstance(samples, list) or not samples:
            continue
        reading = samples[0]
        if type(reading) not in (int, float) or not math.isfinite(reading):
            continue
        if name == "dew_point_2m":
            result["dew_point_c"] = reading
        elif -90 <= reading <= 65:
            temperatures.append(reading)
    if temperatures:
        result["temp_c"] = min(temperatures)
    return result


def pm25_proxy(concentration):
    # Indicative Indian PM2.5 sub-index from a single reading (not a 24-hour multi-pollutant AQI).
    if not math.isfinite(concentration) or concentration < 0:
        raise ValueError("Invalid PM2.5 concentration")
    previous, score = 0, 0
    for limit, next_score in [(30, 50), (60, 100), (90, 200), (120, 300), (250, 400)]:
        if concentration <= limit:
            return round(score + (concentration - previous) * (next_score - score) / (limit - previous))
        previous, score = limit, next_score
    return 401  # Lower bound of the open-ended severe band.


def timestamp(row):
    return int(datetime.fromisoformat(row["utc"].replace("Z", "+00:00")).timestamp())


def candidates(locations, now):
    """The location directory includes closed stations and historical archives."""
    eligible = []
    for loc in locations:
        try:
            if loc.get("isMobile") or not 0 <= now-timestamp(loc["datetimeLast"]) <= 21600:
                continue
            sensors = {s["id"] for s in loc["sensors"] if s["parameter"]["id"] == 2
                       and s["parameter"]["units"] in ("µg/m³", "μg/m³", "ug/m3")}
            if sensors:
                eligible.append((loc, sensors))
        except (KeyError, TypeError, ValueError, AttributeError, OverflowError):
            continue
    return sorted(eligible, key=lambda pair: pair[0].get("distance") or 0)


def stations(area, now):
    key = os.environ.get("OPENAQ_API_KEY")
    if not key:
        raise ValueError("OpenAQ key absent")
    headers = {"X-API-Key": key}
    base = "https://api.openaq.org/v3/locations"
    locations = fetch(base, {"coordinates": f"{area['lat']},{area['lng']}", "radius": 25000,
                             "parameters_id": 2, "limit": 250}, headers)["results"]
    result = []
    for location, sensors in candidates(locations, now)[:3]:
        try:
            station_id = int(location["id"])
            latest = fetch(f"{base}/{station_id}/latest", {}, headers)
        except FETCH_ERRORS as error:
            if getattr(error, "code", None) in (401,403,429):
                break
            continue
        readings = []
        for sample in latest.get("results", []):
            try:
                if sample["sensorsId"] not in sensors:
                    continue
                observed = timestamp(sample["datetime"])
                if not 0 <= now-observed <= 21600:
                    continue
                point = sample.get("coordinates") or location["coordinates"]
                lat, lng = float(point["latitude"]), float(point["longitude"])
                value = float(sample["value"])
                if not (-90<=lat<=90 and -180<=lng<=180):
                    continue
                readings.append(dict(lat=lat, lng=lng, pm25=round(value,1),
                                     aqi=pm25_proxy(value), observed_at=observed))
            except (KeyError, TypeError, ValueError, AttributeError, OverflowError):
                continue
        if readings:
            row = max(readings, key=lambda r:r["observed_at"])
            row.update(station_id=station_id, name=location.get("name") or str(station_id),
                       provider=(location.get("provider") or {}).get("name") or "OpenAQ")
            result.append(row)
    if not result:
        raise ValueError("No recent PM2.5 readings")
    return result


def telemetry(area, threshold):
    now = int(time.time())
    payload = {}
    with ThreadPoolExecutor(max_workers=2) as pool:
        forecast = pool.submit(weather, area, threshold, now)
        measurements = pool.submit(stations, area, now)
        try:
            payload.update(forecast.result())
        except FETCH_ERRORS:
            pass  # Retain the existing cutoff and visibility when the forecast is unavailable.
        try:
            payload["stations"] = measurements.result()
        except FETCH_ERRORS:
            pass  # The domain uses its dated per-zone winter snapshot.
    payload["source"] = "LIVE" if "stations" in payload and "cutoff_at" in payload else "CACHED_FALLBACK"
    return payload
