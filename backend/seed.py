from copy import deepcopy
from uuid import uuid4

CONTENTS = (
    (300, ["Fleece blanket", "Woollen cap"]),
    (500, ["Heavy blanket", "Woollen cap", "Socks"]),
    (800, ["Quilt", "Thermal layer", "Woollen cap", "Masks"]),
)


def add_zone(s, config, now, index):
    zone = dict(config)
    zone["status"] = "DISPATCH_READY"
    if s["meta"].get("live"):
        zone.pop("temp_c", None)
        zone.pop("sample_stations", None)
        s["zones"][zone["id"]] = zone
        replenish(s, zone)
        return
    zone.setdefault("temp_c", 5 + index % 3)
    zone["sample_stations"] = [{"distance_km": 9 if index % 6 in (2, 3) else 1.2,
                                "observed_at":now - (28800 if index % 6 in (2, 3) else 1800),
                                "aqi":385 - index % 5 * 6}]
    s["zones"][zone["id"]] = zone
    replenish(s, zone)


def replenish(s, zone):
    """Represent up to six outstanding wishes per stop as its coverage grows."""
    outstanding = sum(k["zone_id"] == zone["id"] and k["status"] != "DELIVERED"
                      for k in s["kits"].values())
    target = min(6, max(0, zone["needed_kits"] - zone["covered_kits"]))
    for i in range(outstanding, target):
        kid = "K-" + uuid4().hex
        cost, items = CONTENTS[(i + zone["covered_kits"]) % len(CONTENTS)]
        s["kits"][kid] = dict(id=kid, zone_id=zone["id"], cost_inr=cost, items=list(items),
                              status="OPEN",version=1)


def seed(area_config, now):
    s = {k:{} for k in ("meta","settings","zones","hubs","kits","pledges","leases","standby",
                          "cells","pins","outbox","runner_slots","santa_slots")}
    s["meta"]["area"] = {k:area_config[k] for k in ("id","name","state","lat","lng")}
    s["settings"]["dispatch"] = dict(policy="HOLD",threshold_m=50,visibility_m=800,
                                     cutoff_at=int(now)+5100,source="CACHED_FALLBACK")
    s["settings"]["dispatch"].update(area_config.get("dispatch",{}))
    if area_config.get("live"):
        s["meta"]["live"] = True
        s["settings"]["dispatch"].update(source="VISIBILITY_UNAVAILABLE", cutoff_at=0,
                                         temp_c=None, visibility_m=None, pm25=None)
    for standby in area_config.get("standby",[]):
        s["standby"][standby["santa_id"]] = dict(standby)
    for i, zone in enumerate(area_config["zones"]):
        add_zone(s, deepcopy(zone), int(now), i)
    for h in area_config["hubs"]:
        s["hubs"][h["id"]] = {**deepcopy(h),"reserved_qty":0,"version":1}
    return s
