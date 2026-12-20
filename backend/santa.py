import hashlib
from .domain_common import change_kit, check, identifier, number, record, stock
from . import tickets, exchange
from .scoring import distance, zone_view


def current(s,user):
    slot=s["santa_slots"].get(user,{})
    return s["pledges"].get(slot.get("assignment_id"))


def journey(s, pledge):
    """Only donor-visible milestones. A released lease must not imply pickup."""
    events = [{"stage": "PLEDGED", "at": pledge.get("pledged_at")}]
    status = pledge["status"]
    if status == "ACTIVE":
        return {"events": events, "deadline": pledge_deadline(s, pledge)}
    if status == "EXPIRED":
        events.append({"stage": "RELEASED", "at": pledge.get("expired_at")})
        return {"events": events}

    events.append({"stage": "AT_HUB", "at": pledge.get("confirmed_at")})
    leases = [row for row in s["leases"].values() if pledge["kit_id"] in row["kit_ids"]]
    for lease in sorted(leases, key=lambda row: row["ttl"]):
        events.append({"stage": "CLAIMED", "at": lease.get("claimed_at")})
        if lease["status"] == "RELEASED":
            events.append({"stage": "UNCLAIMED", "at": lease["released_at"]})
        elif lease["status"] == "EXPIRED":
            events.append({"stage": "RETURNED", "at": lease["ttl"]})
        elif lease["status"] == "ACTIVE":
            return {"events": events, "deadline": lease["ttl"]}
        elif lease["status"] in ("PICKED_UP", "DELIVERED"):
            events.append({"stage": "PICKED_UP", "at": lease.get("picked_up_at")})
    if status == "DELIVERED":
        events.append({"stage": "DELIVERED", "at": pledge["receipt"]["delivered_at"]})
    return {"events": events}


def receipt_view(s, p):
    receipt = p.get("receipt")
    if not receipt:
        return None
    kit = s["kits"][p["kit_id"]]
    zone = s["zones"][kit["zone_id"]]
    result = dict(receipt)
    result.setdefault("exposure_type", zone["exposure_type"])
    result.setdefault("verified_pins", False)
    if "receipt_hash" not in result:
        raw = f"{s['meta']['area']['id']}|{p['kit_id']}|{result['exposure_type']}|{result.get('delivered_at',0)}|{int(result['verified_pins'])}"
        result["receipt_hash"] = hashlib.sha256(raw.encode()).hexdigest()[:16]
    return result


def circle_summary(s, circle_id):
    """Aggregate, non-PII impact counts for a giving circle."""
    if not circle_id:
        return None
    members = [p for p in s["pledges"].values() if p.get("circle_id") == circle_id and p["status"] != "EXPIRED"]
    if not members:
        return None
    delivered = [p for p in members if p["status"] == "DELIVERED"]
    open_air = sum(s["zones"][s["kits"][p["kit_id"]]["zone_id"]]["exposure_type"] == "OPEN_AIR" for p in delivered)
    minutes = [p.get("receipt", {}).get("minutes_before_cutoff") for p in delivered]
    minutes = [m for m in minutes if isinstance(m, (int, float))]
    before_cutoff = sum(m >= 0 for m in minutes)
    return {
        "circle_id": circle_id,
        "total": len(members),
        "delivered": len(delivered),
        "active": sum(p["status"] in ("ACTIVE", "CONFIRMED") for p in members),
        "open_air": open_air,
        "before_cutoff": before_cutoff,
        "avg_minutes": round(sum(minutes) / len(minutes)) if minutes else None,
    }


def view(s,p,now):
    if p is None:
        return {"assignment":None}
    kit=s["kits"][p["kit_id"]]
    z=zone_view(s,s["zones"][kit["zone_id"]],now)
    return {"assignment":{**({"pin":p["ticket"]["pin"]} if p.get("ticket") and p["status"]=="ACTIVE" else {}),**{k:p[k] for k in ("assignment_id","status","budget_cap","drop_hub_id","circle_id")},
                          "kit":{**{k:kit[k] for k in ("id","items","cost_inr")},
                                 **{k:z[k] for k in ("exposure_type","temp_c","aqi_est","confidence_pct","pm25")}},
                          "journey":journey(s,p), "receipt":receipt_view(s,p)},
            "circle_summary":circle_summary(s,p.get("circle_id"))}


def pledge_deadline(s, pledge):
    dispatch = s["settings"]["dispatch"]
    earlier = dispatch.get("pledge_deadlines", {}).get(str(pledge.get("cutoff_epoch", 0)))
    return min(pledge["ttl"], earlier) if earlier is not None else pledge["ttl"]


def assign(s, user, budget, hub, circle, kit, now):
    aid=identifier()
    p=dict(pledged_at=now,assignment_id=aid,santa_id=user,budget_cap=budget,drop_hub_id=hub,
           circle_id=circle,kit_id=kit["id"],status="ACTIVE",ttl=s["settings"]["dispatch"]["cutoff_at"])
    if s["meta"].get("live"):
        p["ticket"]=tickets.issue()
    p["cutoff_epoch"] = s["settings"]["dispatch"].get("cutoff_epoch", 0)
    s["santa_slots"][user]={"assignment_id":aid}
    s["pledges"][aid]=p
    kit["assignment_id"]=aid
    change_kit(kit,"PLEDGED")
    return p


def draw(s, b, user, now):
    previous=current(s,user)
    if previous and previous["status"] in ("ACTIVE","CONFIRMED","DELIVERED"):
        return view(s,previous,now)
    check(s["settings"]["dispatch"]["visibility_m"] is not None,409,"Waiting for a visibility forecast.")
    check(now < s["settings"]["dispatch"]["cutoff_at"],409,"Pledge window has closed")
    budget=number(b.get("budget_cap",500),1,100000,"budget",True)
    hub=b.get("drop_hub_id") or next(iter(s["hubs"]),None)
    record(s["hubs"],hub,"Hub")
    circle=b.get("circle_id","community")
    check(isinstance(circle,str) and 0<len(circle)<=96,400,"Invalid circle")
    scores={i:zone_view(s,z,now)["urgency_score"] for i,z in s["zones"].items()}
    open_kits=[k for k in s["kits"].values() if k["status"]=="OPEN"]
    eligible=[k for k in open_kits if k["cost_inr"]<=budget]
    if any(s["zones"][k["zone_id"]]["exposure_type"]=="OPEN_AIR" for k in open_kits):
        members=[p for p in s["pledges"].values() if p["circle_id"]==circle and p["status"]!="EXPIRED"]
        counts={}
        for p in members:
            zid=s["kits"][p["kit_id"]]["zone_id"]
            counts[zid]=counts.get(zid,0)+1
        eligible=[k for k in eligible if s["zones"][k["zone_id"]]["exposure_type"]!="RAIN_BASERA"
                  or (counts.get(k["zone_id"],0)+1)*10 <= 3*(len(members)+1)]
    check(eligible,409,"No eligible kits within this budget")
    kit=min(eligible,key=lambda k:(-scores[k["zone_id"]],k["cost_inr"],k["id"]))
    return view(s,assign(s,user,budget,hub,circle,kit,now),now)


def expire(s,p,now):
    if p["status"]!="ACTIVE":
        return
    p.pop("ticket",None)
    p["expired_at"]=now
    p["status"]="EXPIRED"
    p.pop("ttl",None)
    change_kit(s["kits"][p["kit_id"]],"RECOVERING")
    eid="recovery-"+p["assignment_id"]
    s["outbox"][eid]=dict(id=eid,type="RECOVERY",kit_id=p["kit_id"],assignment_id=p["assignment_id"])


def act(s,path,b,user,now):
    if path=="/santa/exchange":
        return exchange.act(s,b,user)
    if path=="/santa/hubs":
        return {"hubs":[{"id":h["id"],"name":h["name"]} for h in s["hubs"].values()]}
    if path=="/santa/my-assignment":
        return {"circles":exchange.view(s,user),**view(s,current(s,user),now), "standby":s["standby"].get(user)}
    if path=="/santa/standby":
        check(isinstance(b.get("enabled"),bool),400,"Choose standby availability")
        if b["enabled"]:
            budget=number(b.get("budget_cap"),1,100000,"budget",True)
            s["standby"][user]={"budget_cap":budget}
        else:
            s["standby"].pop(user,None)
        return {"standby":s["standby"].get(user)}
    if path=="/santa/draw":
        return draw(s,b,user,now)
    p=record(s["pledges"],b.get("assignment_id"),"Assignment")
    if path=="/handoff":
        check(p["santa_id"]!=user,403,"A different person must receive this kit.")
        check(p["status"]=="ACTIVE" and now<pledge_deadline(s,p),409,"Ticket closed.")
        if not tickets.verify(p.get("ticket"),b.get("pin"),now):
            return {"invalid_pin":True}
        del p["ticket"]
        p["hub_verified_at"]=now
    else:
        check(p["santa_id"]==user,404,"Assignment not found")
        check(path!="/santa/confirm" or not s["meta"].get("live"),403,"Ask the hub coordinator to verify the ticket.")
    if path=="/santa/dropout":
        check(p["status"] in ("ACTIVE","EXPIRED"),409,"Pledge already fulfilled")
        expire(s,p,now)
    else:
        if p["status"]=="ACTIVE":
            check(now<pledge_deadline(s,p),409,"Pledge has expired")
            p["confirmed_at"]=now
            p["status"]="CONFIRMED"
            p.pop("ttl")
            kit=s["kits"][p["kit_id"]]
            kit["hub_id"]=p["drop_hub_id"]
            change_kit(kit,"HUB_RESERVED")
            stock(s["hubs"][kit["hub_id"]],reserved=1)
        else:
            check(p["status"] in ("CONFIRMED","DELIVERED"),409,"Pledge has expired")
    return {"ok":True} if path=="/handoff" else view(s,p,now)


def recovery(s,path,b,now):
    if "event_id" in b:
        b=record(s["outbox"],b["event_id"],"Recovery event")
    p=record(s["pledges"],b.get("assignment_id"),"Assignment")
    kit=s["kits"][p["kit_id"]]
    check(b.get("kit_id",kit["id"])==kit["id"],400,"Kit does not match pledge")
    if path=="/internal/expire":
        expire(s,p,now)
        return {"assignment_id":p["assignment_id"],"kit_id":kit["id"]}
    check(p["status"]=="EXPIRED",409,"Pledge is still active")
    if path=="/internal/standby":
        if "replacement" in p:
            return {"matched":True,"santa_id":p["replacement"]}
        if kit["status"]=="RECOVERING" and kit.get("assignment_id")==p["assignment_id"] and now<s["settings"]["dispatch"]["cutoff_at"]:
            for uid,row in sorted(s["standby"].items()):
                if uid!=p["santa_id"] and row["budget_cap"]>=kit["cost_inr"] and current(s,uid) is None:
                    assign(s,uid,row["budget_cap"],p["drop_hub_id"],p["circle_id"],kit,now)
                    p["resolved_at"]=now
                    p["replacement"]=uid
                    return {"matched":True,"santa_id":uid}
        return {"matched":False}
    if "fallback_hub" in p:
        return {"reserved":True,"hub_id":p["fallback_hub"]}
    if kit["status"]!="RECOVERING" or kit.get("assignment_id")!=p["assignment_id"]:
        return {"reserved":False,"hub_id":None}
    hubs=[h for h in s["hubs"].values() if h["available_qty"]>0]
    p["resolved_at"]=now
    if not hubs:
        # Leave the unmet wish available to a future donor or stocked runner.
        p["unfilled"]=True
        kit.pop("assignment_id", None)
        change_kit(kit, "OPEN")
        return {"reserved":False,"hub_id":None}
    hub=min(hubs,key=lambda h:(distance(h,s["zones"][kit["zone_id"]]),h["id"]))
    stock(hub,-1,1)
    p["hub_after"] = {"available": hub["available_qty"], "reserved": hub["reserved_qty"]}
    kit["hub_id"]=p["fallback_hub"]=hub["id"]
    change_kit(kit,"HUB_RESERVED")
    return {"reserved":True,"hub_id":hub["id"]}


def circle(s,b,now):
    cid=b.get("circle_id","demo-circle")
    result=dict(matched=0,open_air_matches=0,indoor_matches=0,circle_id=cid)
    for i,budget in enumerate([300,500,800,300,500,800,300,500]):
        uid=f"demo-circle-{i}" if i else "demo-santa"
        a=draw(s,{"budget_cap":budget,"circle_id":cid},uid,now)["assignment"]
        result["matched"]+=1
        exposure=a["kit"]["exposure_type"]
        result["open_air_matches"]+=int(exposure=="OPEN_AIR")
        result["indoor_matches"]+=int(exposure=="RAIN_BASERA")
    return result
