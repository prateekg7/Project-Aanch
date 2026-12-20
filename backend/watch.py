"""Hourly national forecast. Independent of operational enrolment and OpenAQ."""
import time

from .cloud_telemetry import FETCH_ERRORS, fetch
from .conditions import WEATHER


def snapshot(data, now):
    hourly = data['hourly']
    times = hourly['time']
    if not times or not times[0] <= now < times[0]+3600:
        raise ValueError('stale forecast')
    rows = []
    for i, stamp in enumerate(times[:8]):
        if stamp != times[0]+3600*i:
            raise ValueError('invalid interval')
        vis = hourly['visibility'][i]
        temp = hourly['temperature_2m'][i]
        if type(vis) not in (int, float) or not 0 <= vis <= 200000:
            break
        rows.append([stamp, vis, temp if type(temp) in (float, int) and -90 <= temp <= 65 else None])
    if not rows:
        raise ValueError('missing visibility')
    return {'at': now, 'rows': rows}


def refresh_watch(db, areas):
    now = int(time.time())
    live = sorted((a for a in areas if a.get('live')), key=lambda a:a['id'])
    count = 0
    previous = None
    for start in range(0, len(live), 16):
        group = live[start:start+16]
        try:
            data = fetch(WEATHER, dict(latitude=','.join(str(a['lat']) for a in group),
                                       longitude=','.join(str(a['lng']) for a in group),
                                       hourly='visibility,temperature_2m', forecast_hours=8,
                                       timeformat='unixtime'))
            if isinstance(data, dict):
                data = [data]
            if len(data) != len(group):
                raise ValueError('missing location')
        except FETCH_ERRORS as error:
            print('watch batch unavailable', start, type(error).__name__)
            continue
        readings = {}
        for i, (area, entry) in enumerate(zip(group, data)):
            try:
                if entry.get('location_id',i) == i:
                    readings[area['id']] = snapshot(entry, now)
            except FETCH_ERRORS + (AttributeError,):
                continue
        if readings:
            count += len(readings)
            if len(readings) < len(group):
                # A single malformed location must not erase its last fresh forecast.
                if previous is None:
                    previous = db.watch_weather()
                for area in group:
                    key = area['id']
                    old = previous.get(key) if isinstance(previous, dict) else None
                    if old and 0 <= now-old['at'] < 7200:
                        readings.setdefault(key, old)
            db.save_watch(start, readings, now)
    print('national forecast', count, 'of', len(live))
    if live and not count:
        raise RuntimeError('National weather unavailable')
    return count


def merge_weather(info, forecast, now):
    if not forecast or not 0 <= now-forecast['at'] < 7200:
        return
    rows = [row for row in forecast['rows'] if row[0]+3600 > now]
    if not rows or rows[0][0] > now:
        return
    if info.get('visibility_m') is not None and (info.get('weather_at') or 0) >= forecast['at']:
        return
    info.update(weather_at=forecast['at'], visibility_m=rows[0][1], temp_c=rows[0][2],
                cutoff_at=next((t for t,v,_ in rows if v < info['threshold_m']), 0))
