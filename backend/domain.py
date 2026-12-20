"""Area-scoped operations. The caller commits successful mutations in one transaction."""
from . import citizen, runner, santa, field
from .domain_common import DomainError, check, number, identifier, record
from .scoring import distance, ranked_zones, station_rings
from .scenario_history import history_view

ROLES={
    "SANTA":{"/santa/exchange","/santa/draw","/santa/my-assignment","/santa/hubs","/santa/standby","/santa/confirm","/santa/dropout"},
    "APPLICANT":{"/volunteer"},
    "RUNNER":{"/checkin","/entrances/propose","/warroom/state","/runner/optimize","/runner/claim","/runner/pickup","/runner/deliver","/runner/release","/runner/my-lease"},
    "MEMBER":{"/citizen/reports"},
    "CITIZEN":{"/entrances","/entrances/closed","/citizen/pin"},
    "COORDINATOR":{"/handoff","/volunteer/review","/duty","/checkin/resolve","/entrances/review","/warroom/state","/citizen/verify","/settings"},
    "SYSTEM":{"/warroom/state","/internal/expire","/internal/standby","/internal/reserve","/internal/sweep",
              "/internal/telemetry","/internal/promote","/internal/circle"},
}
PATHS=set.union(*ROLES.values())


def settings_view(s):
    return {k:v for k,v in s["settings"]["dispatch"].items() if k not in ("stations", "cutoff_epoch", "pledge_deadlines")}


def telemetry(s,b):
    cfg=s["settings"]["dispatch"]
    data={}
    for key,low,high in (("temp_c",-90,65),("visibility_m",0,200000),("cutoff_at",0,32503680000)):
        if key in b:
            data[key]=number(b[key],low,high,key)
    if "source" in b:
        check(isinstance(b["source"],str) and 0<len(b["source"])<=64,400,"Invalid source")
        data["source"]=b["source"]
    if "stations" in b:
        rows=b["stations"]
        check(isinstance(rows,list) and len(rows)<=100,400,"Invalid station list")
        data["stations"]=[]
        for st in rows:
            check(isinstance(st,dict),400,"Invalid station")
            row={k:number(st.get(k),lo,hi,k) for k,lo,hi in
                 (("lat",-90,90),("lng",-180,180),("aqi",0,500),("observed_at",0,32503680000))}
            data["stations"].append(row)
    if data.get("source")=="CACHED_FALLBACK":
        cfg.pop("temp_c",None)
        cfg.pop("stations",None)
    # Keep the earliest revised deadline for each group of outstanding pledges.
    # This makes a forecast change one settings write even with hundreds of Santas.
    if "cutoff_at" in data and data["cutoff_at"] < cfg["cutoff_at"]:
        epochs = {str(p.get("cutoff_epoch", 0)) for p in s["pledges"].values() if p["status"] == "ACTIVE"}
        previous = cfg.get("pledge_deadlines", {})
        cutoff = int(data["cutoff_at"])
        cfg["pledge_deadlines"] = {key: min(previous.get(key, cutoff), cutoff) for key in epochs}
        cfg["cutoff_epoch"] = cfg.get("cutoff_epoch", 0) + 1
    cfg.update(data)
    return {"settings":settings_view(s)}


def apply(state,path,body,role,user,now):
    s,b=state,body
    now=int(now)
    check(path in PATHS,404,"Unknown operation")
    if role=="APPLICANT" and path!="/volunteer" and field.status(s,user)=="approved":
        role="RUNNER"
    check(path in ROLES.get(role,set()),403,"Role cannot access this operation")
    check(isinstance(user,str) and user,403,"Missing actor identity")
    check(isinstance(b,dict),400,"Request body must be an object")
    if path=="/entrances":
        return field.published(s,now)
    if path=="/entrances/closed":
        return field.closed(s,b,now)
    if path=="/checkin/resolve":
        return field.resolve(s,b,now)
    operations={"/volunteer":field.volunteer, "/volunteer/review":field.review,
                "/duty":field.duty, "/checkin":field.checkin,
                "/entrances/propose":field.propose, "/entrances/review":field.confirm}
    if path in operations:
        return operations[path](s,b,user,now)
    if path=="/handoff" or path.startswith("/santa/"):
        return santa.act(s,path,b,user,now)
    if path.startswith("/runner/"):
        return runner.act(s,path,b,user,now)
    if path.startswith("/citizen/") or path=="/internal/promote":
        return citizen.act(s,path,b,user,now)
    if path=="/warroom/state":
        leases=[{k:l[k] for k in ("id","status","kit_count","hub_id","ttl")} for l in s["leases"].values()
                if l["status"] in ("ACTIVE","PICKED_UP")]
        from .tickets import desk
        from .scenario_history import trace_view
        forecast_hours = []
        if s["meta"].get("live"):
            from .conditions import public as public_conditions
            forecast_hours = public_conditions(s, now).get("hours", [])
        return {**({"tickets":desk(s,user,now),"traces":trace_view(s)} if role=="COORDINATOR" else {}),
                "field":field.board(s,role,user,now), **({"scenarios":history_view(s)} if role=="COORDINATOR" else {}),
                "area":{**s["meta"]["area"],"live":bool(s["meta"].get("live"))},"zones":ranked_zones(s,now),"hubs":runner.hub_inventory(s),
                "settings":settings_view(s),"leases":leases,"cells":list(s["cells"].values()),
                "stations":station_rings(s,now),"forecast_hours":forecast_hours}
    if path=="/settings":
        if b.get("action") in ("register_hub", "count_stock"):
            check(s["meta"].get("live"),400,"Live operations only")
            qty=number(b.get("available_qty"),0,100000,"unreserved kits",True)
            if b["action"]=="register_hub":
                name=b.get("name")
                check(isinstance(name,str) and 5<=len(name.strip())<=150,400,"Enter a hub name and address")
                check(b.get("verified") is True,400,"Confirm permission and stock first")
                point={k:number(b.get(k),-limit,limit,k) for k,limit in (("lat",90),("lng",180))}
                check(distance(point,s["meta"]["area"])<=100,400,"Hub outside the operating area")
                check(all(h["name"].casefold()!=name.strip().casefold() and distance(h,point)>.01
                          for h in s["hubs"].values()),409,"Hub already registered")
                hub=dict(id=identifier(),name=name.strip(),**point,version=1,reserved_qty=0)
                s["hubs"][hub["id"]]=hub
            else:
                hub=record(s["hubs"],b.get("hub_id"),"Hub")
                check(hub["version"]==b.get("version"),409,"Stock changed. Refresh and recount.")
                hub["version"]+=1
            hub.update(available_qty=qty,counted_at=now)
            return {"hub":hub}
        policy=b.get("policy")
        check(policy in ("HOLD","WARN"),400,"Choose HOLD or WARN")
        threshold=number(b.get("threshold_m"),1,10000,"visibility threshold",True)
        s["settings"]["dispatch"].update(policy=policy,threshold_m=threshold)
        if s["meta"].get("live"):
            from .conditions import project
            project(s,now)
        return {"settings":settings_view(s)}
    if path=="/internal/telemetry":
        return telemetry(s,b)
    if path=="/internal/circle":
        return santa.circle(s,b,now)
    if path=="/internal/sweep":
        leases=pledges=0
        for l in s["leases"].values():
            if l["status"]=="ACTIVE" and now>=l["ttl"]:
                runner.release(s,l)
                leases+=1
                if leases >= 2: break
        for p in s["pledges"].values():
            if p["status"]=="ACTIVE" and now>=santa.pledge_deadline(s,p):
                santa.expire(s,p,now)
                pledges+=1
                if pledges >= 8: break
        return {"expired_leases":leases,"expired_pledges":pledges}
    return santa.recovery(s,path,b,now)
