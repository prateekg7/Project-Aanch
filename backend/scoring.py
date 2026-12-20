"""Distances in kilometres and staleness-weighted hazard estimates."""
import math

EXPOSURE = {"OPEN_AIR": 1.8, "TENT": 1.3, "RAIN_BASERA": 1.0}


def distance(a, b):
    lat1, lat2 = math.radians(a["lat"]), math.radians(b["lat"])
    dlat = lat2 - lat1
    dlng = math.radians(b["lng"] - a["lng"])
    h = math.sin(dlat/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin(dlng/2)**2
    return 12742 * math.asin(math.sqrt(min(1, h)))


def zone_view(s, zone, now):
    cfg = s["settings"]["dispatch"]
    weighted = total = confidence = 0.0
    latest_station = None
    live = s["meta"].get("live")
    for st in cfg.get("stations", [] if live else zone.get("sample_stations", [])):
        if live and not 0 <= now-st["observed_at"] <= 6*3600:
            continue
        km = max(0.5, st["distance_km"] if "distance_km" in st else distance(zone, st))
        if live and km > 25:
            continue
        age = max(0, (now - st["observed_at"]) / 3600)
        if latest_station is None or st["observed_at"] > latest_station["observed_at"]:
            latest_station = {"observed_at":st["observed_at"],"km":km}
        recency = math.exp(-0.23 * age)
        weight = recency / km**1.5
        weighted += weight * st["aqi"]
        total += weight
        confidence = max(confidence, math.exp(-0.15 * km) * recency)
    aqi = (weighted/total if total else 310) * confidence + 310 * (1-confidence)
    temperature = cfg.get("temp_c", zone.get("temp_c"))
    cold = max(0, min(1, (20-temperature)/20)) if temperature is not None else None
    if s["meta"].get("live"):
        # A shared city model cannot distinguish pollution between neighbourhoods.
        # Prioritise exposure and shortfall even when environmental feeds fail.
        hazard = 1 + (cold or 0)
        aqi = weighted/total if total else None
        if aqi is not None:
            hazard += .55 * confidence * max(0, min(1, (aqi-50)/450))
    else:
        hazard = .45*cold + .55*max(0, min(1, (aqi-50)/450))
    allocated = sum(k["zone_id"] == zone["id"] and k["status"] not in ("OPEN","DELIVERED")
                    for k in s["kits"].values())
    coverage = min(1, (zone["covered_kits"] + allocated) / max(1,zone["needed_kits"]))
    score = EXPOSURE[zone["exposure_type"]] * hazard * (1-coverage)
    return {**{k:v for k,v in zone.items() if k != "sample_stations"},
            "temp_c":temperature,"coverage":coverage,"allocated_kits":allocated,
            "urgency_score":round(100*score,1),"confidence_pct":round(100*confidence),
            "pm25":cfg.get("pm25"), "aqi_est":round(aqi) if aqi is not None else None,
            "latest_station_at":latest_station["observed_at"] if latest_station else None,
            "latest_station_km":round(latest_station["km"],1) if latest_station else None}


def station_rings(s, now):
    """Sanitized station halos for map uncertainty visualization (live or demo)."""
    cfg = s["settings"]["dispatch"]
    live = s["meta"].get("live")
    area = s.get("meta", {}).get("area")
    rows = []
    seen = set()
    raw = cfg.get("stations")
    if raw:
        sources = raw
    elif live:
        sources = []
    else:
        sources = []
        # Synthesize illustrative station coordinates around demo zones when sample data lacks lat/lng.
        for z in s.get("zones", {}).values():
            for st in z.get("sample_stations", []):
                km = st.get("distance_km", 1.2)
                offset = km / 111.0
                sources.append({
                    "lat": round(z["lat"] + offset * 0.72, 5),
                    "lng": round(z["lng"] + offset * 0.68, 5),
                    "aqi": st["aqi"],
                    "observed_at": st["observed_at"],
                    "distance_km": km,
                    "name": f"Sample monitor · {z['name']}",
                    "provider": "SIMULATED",
                })
    for st in sources:
        if "lat" not in st or "lng" not in st:
            continue
        age_sec = max(0, now - st["observed_at"])
        if live and not 0 <= now - st["observed_at"] <= 6 * 3600:
            continue
        km = max(0.5, st["distance_km"] if "distance_km" in st else (distance(area, st) if area else 1.0))
        if live and km > 25:
            continue
        key = (round(st["lat"], 4), round(st["lng"], 4), int(st["observed_at"]))
        if key in seen:
            continue
        seen.add(key)
        age_h = age_sec / 3600
        recency = math.exp(-0.23 * age_h)
        conf = max(0.0, min(1.0, math.exp(-0.15 * km) * recency))
        rows.append({
            "lat": st["lat"],
            "lng": st["lng"],
            "aqi": round(st["aqi"]),
            "pm25": st.get("pm25"),
            "observed_at": int(st["observed_at"]),
            "age_min": round(age_sec / 60),
            "distance_km": round(km, 1),
            "confidence_pct": round(100 * conf),
            "radius_m": round(max(600, min(7500, 750 + km * 280 + age_h * 520))),
            "name": st.get("name") or "Air monitor",
            "provider": st.get("provider") or ("OpenAQ" if live else "SIMULATED"),
        })
    return rows[:12]


def ranked_zones(s, now):
    return sorted((zone_view(s,z,now) for z in s["zones"].values()),
                  key=lambda z:(-z["urgency_score"],z["id"]))
