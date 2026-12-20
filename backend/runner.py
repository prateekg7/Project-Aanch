from collections import Counter
from datetime import datetime, timedelta, timezone
import hashlib

from .domain_common import check, record, fog_warning, change_kit, stock, identifier
from .scoring import distance, zone_view
from . import tickets
from .seed import replenish

CAPACITY = {"TWO_WHEELER":6, "HATCHBACK":25}
IST = timezone(timedelta(hours=5,minutes=30))


def eligible(kit, hub):
    return kit["status"]=="OPEN" or (kit["status"]=="HUB_RESERVED" and kit.get("hub_id")==hub["id"])


def route_view(s,hub,vehicle,kit_ids):
    stops={}
    for kid in kit_ids:
        zid=s["kits"][kid]["zone_id"]
        stop=stops.setdefault(zid,{"name":s["zones"][zid]["name"],"zone_id":zid,"kit_ids":[],"quantity":0})
        stop["kit_ids"].append(kid)
        stop["quantity"]+=1
    km=0
    previous=hub
    for zid in stops:
        z=s["zones"][zid]
        km+=distance(previous,z)
        previous=z
    return {"hub_id":hub["id"],"vehicle_type":vehicle,"kit_ids":kit_ids,"kit_count":len(kit_ids),
            "versions":{kid:s["kits"][kid]["version"] for kid in kit_ids},"stops":list(stops.values()),
            "distance_km":round(km,2)}


def optimize(s,hub,vehicle,now):
    remaining=hub["available_qty"]
    groups={}
    for k in s["kits"].values():
        if eligible(k,hub) and (remaining or k["status"]=="HUB_RESERVED"):
            groups.setdefault(k["zone_id"],[]).append(k)
    scores={z:zone_view(s,s["zones"][z],now)["urgency_score"] for z in groups}
    for group in groups.values():
        group.sort(key=lambda k:(k["status"]!="HUB_RESERVED", k["id"]))
    order=[]
    previous=hub
    while groups and len(order)<3:
        def priority(z):
            # Already funded kits still merit dispatch at fully allocated sites.
            reserved=sum(k["status"]=="HUB_RESERVED" for k in groups[z])
            return ((scores[z]+reserved)/max(.25,distance(previous,s["zones"][z])),z)
        zid=max(groups,key=priority)
        order.append(groups.pop(zid))
        previous=s["zones"][zid]
    selected=[[] for _ in order]
    # Take one kit per stop per pass to split a trunk across high-priority destinations.
    for i in range(max(map(len,order),default=0)):
        for group,dest in zip(order,selected):
            if i>=len(group) or sum(map(len,selected))>=CAPACITY[vehicle]:
                continue
            k=group[i]
            if k["status"]=="OPEN":
                if not remaining:
                    continue
                remaining-=1
            dest.append(k["id"])
    return route_view(s,hub,vehicle,[kid for dest in selected for kid in dest])


def hub_inventory(s):
    waiting = Counter(k["hub_id"] for k in s["kits"].values() if k["status"] == "HUB_RESERVED")
    return [{**hub, "awaiting_runner": waiting[hub["id"]]} for hub in s["hubs"].values()]


def public(s, lease, warning=None):
    if lease is None:
        return {"lease":None}
    result = {k:v for k,v in lease.items() if k not in ("runner_id","original")}
    result["stops"]=[{k:v for k,v in stop.items() if k!="ticket"} for stop in lease["stops"]]
    # Derive from the accepted bundle, never a client-provided packing list.
    if lease["status"] in ("ACTIVE", "PICKED_UP"):
        result["contents"] = {kid: s["kits"][kid]["items"] for kid in lease["kit_ids"]}
    return {"lease":result,"warning":warning}


def check_dispatch(s, now):
    warning=fog_warning(s,now)
    check(s["settings"]["dispatch"]["visibility_m"] is not None,409,warning)
    check(not warning or s["settings"]["dispatch"]["policy"]=="WARN",409,warning)
    return warning


def act(s,path,b,user,now):
    slot=s["runner_slots"].get(user,{})
    old=s["leases"].get(slot["lease_id"]) if slot.get("lease_id") else None
    if path=="/runner/my-lease":
        return public(s,old)
    if path in ("/runner/claim","/runner/optimize"):
        hub=record(s["hubs"],b.get("hub_id"),"Hub")
        vehicle=b.get("vehicle_type")
        check(isinstance(vehicle,str) and vehicle in CAPACITY,400,"Unknown vehicle type")
        if path=="/runner/optimize":
            result = {"route": optimize(s, hub, vehicle, now), "warning": fog_warning(s, now)}
            if "compare_with" in b:
                choice = b["compare_with"]
                check(isinstance(choice, dict), 400, "Choose a hub and a vehicle")
                alternate = record(s["hubs"], choice.get("hub_id"), "Hub")
                kind = choice.get("vehicle_type")
                check(isinstance(kind, str) and kind in CAPACITY, 400, "Unknown vehicle type")
                check((alternate["id"], kind) != (hub["id"], vehicle), 400, "Change the hub or vehicle")
                result.update(alternative=optimize(s, alternate, kind, now), compared_at=now)
            return result
        warning=check_dispatch(s,now)
        check(not old or old["status"] not in ("ACTIVE","PICKED_UP"),409,"Finish the active route first")
        ids=b.get("kit_ids")
        check(isinstance(ids,list) and 0<len(ids)<=CAPACITY[vehicle]
              and all(isinstance(k,str) for k in ids) and len(set(ids))==len(ids),400,"Invalid kit bundle")
        versions=b.get("versions")
        check(isinstance(versions,dict),400,"Supply the proposed kit versions")
        rows=[record(s["kits"],i,"Kit") for i in ids]
        available=sum(k["status"]=="OPEN" for k in rows)
        if available>hub["available_qty"] or not all(eligible(k,hub) and
              type(versions.get(k["id"])) is int and versions[k["id"]]==k["version"] for k in rows):
            alt=optimize(s,hub,vehicle,now)["stops"]
            check(False,409,"Bundle changed; choose a new route",alternative_stop=alt[0]["name"] if alt else None)
        route=route_view(s,hub,vehicle,ids)
        check(len(route["stops"])<=3,400,"A route supports up to three stops")
        lease={**route,"claimed_at":now,"id":identifier(),"runner_id":user,"status":"ACTIVE","ttl":now+1200,
               "original":{k["id"]:k["status"] for k in rows}}
        stock(hub,-available,available)
        for k in rows:
            change_kit(k,"CLAIMED")
        s["leases"][lease["id"]]=lease
        s["runner_slots"][user]={"lease_id":lease["id"]}
        return public(s,lease,warning)
    lease=record(s["leases"],b.get("lease_id"),"Lease")
    check(lease["runner_id"]==user,404,"Lease not found")
    if path=="/runner/release":
        if lease["status"] in ("EXPIRED", "RELEASED"):
            return public(s, lease)
        check(lease["status"] == "ACTIVE", 409, "Collected kits cannot be released.")
        release(s, lease)
        if now < lease["ttl"]:
            lease.update(status="RELEASED", released_at=now)
        return public(s, lease)
    if path=="/runner/pickup":
        if lease["status"]=="PICKED_UP":
            return public(s,lease)
        warning=check_dispatch(s,now)
        check(lease["status"]=="ACTIVE" and now<lease["ttl"],409,"Pickup lease is no longer active")
        if s["meta"].get("live"):
            for stop in lease["stops"]:
                stop["ticket"]=tickets.issue()
        lease["picked_up_at"]=now
        lease["status"]="PICKED_UP"
        stock(s["hubs"][lease["hub_id"]],reserved=-lease["kit_count"])
        return public(s,lease,warning)
    stops = lease["stops"]
    if "zone_id" in b:
        stops = [stop for stop in stops if stop["zone_id"] == b["zone_id"]]
        check(stops, 400, "Stop is outside this route")
    if lease["status"] == "DELIVERED":
        return public(s,lease)
    check(lease["status"] == "PICKED_UP", 409, "Confirm pickup before delivery")
    for stop in stops:
        if "delivered_at" in stop:
            continue
        if s["meta"].get("live"):
            check(len(stops)==1 and "zone_id" in b,400,"Verify one stop at a time.")
            if not tickets.verify(stop.get("ticket"),b.get("pin"),now):
                return {"invalid_pin":True}
            del stop["ticket"]
            stop["field_verified_at"]=now
        deliver_stop(s, stop, now)
        stop["delivered_at"] = now
    if all("delivered_at" in stop for stop in lease["stops"]):
        lease["status"] = "DELIVERED"
    return public(s,lease)


def deliver_stop(s, stop, now):
    for kid in stop["kit_ids"]:
        kit=s["kits"][kid]
        zone=s["zones"][kit["zone_id"]]
        zone["covered_kits"]+=1
        change_kit(kit,"DELIVERED")
        p=s["pledges"].get(kit.get("assignment_id"))
        if p and p["status"]=="CONFIRMED":
            z=zone_view(s,zone,now)
            settings=s["settings"]["dispatch"]
            minutes=(settings["cutoff_at"]-now)//60
            when=datetime.fromtimestamp(now,IST).strftime("%H:%M IST")
            text=(f"Your kit {kid} reached a {z['exposure_type'].lower().replace('_',' ')} relief stop "
                  f"at {when}, {abs(minutes)} min {'before' if minutes>=0 else 'after'} the fog cutoff "
                  f"({z['temp_c']} °C, estimated AQI {z['aqi_est']}).")
            if s["meta"].get("live"):
                text=f"Your kit {kid} reached a {z['exposure_type'].lower().replace('_',' ')} relief stop at {when}."
            verified_pins = bool(p.get("hub_verified_at") and stop.get("field_verified_at"))
            raw_hash = f"{s['meta']['area']['id']}|{kid}|{z['exposure_type']}|{now}|{settings['cutoff_at']}|{int(verified_pins)}"
            receipt_hash = hashlib.sha256(raw_hash.encode()).hexdigest()[:16]
            p.update(status="DELIVERED",receipt={
                "message":text,
                "delivered_at":now,
                "kit_id":kid,
                "exposure_type":z["exposure_type"],
                "minutes_before_cutoff":int(minutes) if settings.get("visibility_m") is not None else None,
                "verified_pins":verified_pins,
                "receipt_hash":receipt_hash,
            })
            eid="receipt-"+p["assignment_id"]
            s["outbox"][eid]=dict(id=eid,type="RECEIPT",kit_id=kid,assignment_id=p["assignment_id"],
                                  santa_id=p["santa_id"],message=text)
    replenish(s, s["zones"][stop["zone_id"]])


def release(s,lease):
    available=0
    for kid,original in lease["original"].items():
        change_kit(s["kits"][kid],original)
        available+=int(original=="OPEN")
    stock(s["hubs"][lease["hub_id"]],available,-available)
    lease["status"]="EXPIRED"
