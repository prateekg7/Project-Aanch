"""Area-scoped volunteer approvals, optional safety check-ins and public entrance shifts."""
from functools import lru_cache
import json
from pathlib import Path
from .domain_common import check, record, number, identifier, fog_warning
from .scoring import distance


def text(value, limit=50):
    check(isinstance(value, str) and value.isprintable() and 2 <= len(value.strip()) <= limit,
          400, "Enter a short public label.")
    return value.strip()


def choice(value, allowed):
    check(value in allowed, 400, "Invalid selection.")
    return value


def status(s, user):
    return s.get("volunteers", {}).get(user, {}).get("status")


def history(s, user):
    leases = [l for l in s["leases"].values() if l["runner_id"] == user]
    drops = [stop for l in leases for stop in l["stops"] if stop.get("delivered_at")]
    return dict(routes=sum(l["status"] == "DELIVERED" for l in leases),
                stops=len(drops), kits=sum(stop["quantity"] for stop in drops))


def profile(s, user):
    return dict(application=s.get("volunteers", {}).get(user), contributions=history(s, user))


def volunteer(s, b, user, now):
    if b.get("action") == "apply":
        check(status(s,user) in (None, "declined"), 409, "Application already processed.")
        row = dict(id=identifier(), name=text(b.get("name")),
                   vehicle=choice(b.get("vehicle"), ("TWO_WHEELER", "HATCHBACK")),
                   availability=choice(b.get("availability"), ("Morning","Evening","Overnight")),
                   status="pending", submitted=now)
        s.setdefault("volunteers", {})[user] = row
    else:
        choice(b.get("action"), ("status",))
    return profile(s,user)


def review(s, b, user, now):
    entry = next(((uid,row) for uid,row in s.get("volunteers",{}).items()
                  if row["id"] == b.get("id")), None)
    check(entry is not None,404,"Application not found.")
    uid,row = entry
    check(uid != user,403,"Another coordinator must review your application.")
    decision = choice(b.get("decision"), ("approved","declined","revoked"))
    if decision == "revoked":
        check(row["status"] == "approved",409,"Approval changed.")
        check(not any(l["runner_id"]==uid and l["status"] in ("ACTIVE","PICKED_UP")
                      for l in s["leases"].values()),409,"Resolve the active route first.")
        check(uid not in s.get("checkins",{}),409,"Resolve the active check-in first.")
    else:
        check(row["status"] == "pending",409,"Approval changed.")
    row.update(status=decision, decided=now)
    s.setdefault("decisions",{})[identifier()] = dict(application=row["id"], by=user,
                                                     decision=decision, at=now)
    return {"status":decision}


def duty(s, b, user, now):
    contacts = s.setdefault("duty",{})
    if b.get("action") == "start":
        key = contacts.get(user,{}).get("id") or identifier()
        contacts[user] = dict(id=key,name=text(b.get("name")), until=now+8*3600)
    else:
        choice(b.get("action"), ("end",))
        key = record(contacts,user,"Duty shift")["id"]
        check(not any(c["contact"]==key for c in s.get("checkins",{}).values()),
              409,"Close outstanding check-ins before leaving duty.")
        del contacts[user]
    return {"ok":True}


def checkin(s, b, user, now):
    rows = s.setdefault("checkins",{})
    if b.get("action") == "start":
        due = number(b.get("due"),now+60,now+8*3600,"return time",True)
        contact = next((c for c in s.get("duty",{}).values() if c["id"]==b.get("contact")),None)
        check(contact and contact["until"]>=due,409,"Select a coordinator on duty until your return.")
        check(user not in rows,409,"Check-in already scheduled.")
        rows[user] = dict(id=identifier(), runner=text(b.get("runner")), contact=contact["id"],
                          coordinator=contact["name"], due=due, started=now)
    else:
        choice(b.get("action"), ("safe",))
        # Retries for an old shift must never acknowledge the next shift.
        if user in rows:
            check(rows[user]["id"]==b.get("id"),409,"Check-in changed.")
            del rows[user]
    return {"ok":True}


def resolve(s,b,now):
    rows = s.get("checkins",{})
    for uid,row in list(rows.items()):
        if row["id"]==b.get("id"):
            check(now>=row["due"],409,"Check-in is still active.")
            del rows[uid]
    return {"ok":True}


@lru_cache(maxsize=1)
def listings():
    return json.loads(Path(__file__).with_name("config").joinpath("sites.json").read_text())


def site(s,b):
    key=b.get("site")
    area=s["meta"]["area"]
    ref=record(listings(),key,"Listing")
    check(ref["city"]==area["name"] and ref["state"]==area["state"],400,"Listing outside this city.")
    return key,ref


def propose(s,b,user,now):
    key,ref=site(s,b)
    point=dict(lat=number(b.get("lat"),-90,90,"latitude"),lng=number(b.get("lng"),-180,180,"longitude"))
    anchor=ref if ref.get("lat") is not None else s["meta"]["area"]
    check(distance(point,anchor)<=(1 if anchor is ref else 30),400,"Entrance outside the listing area.")
    check(b.get("confirmed") is True,400,"Confirm the site with staff.")
    rows=s.setdefault("suggestions",{})
    check(key not in rows,409,"A suggestion is already under review.")
    rows[key]=dict(id=identifier(), site=key, by=user, submitted=now, name=ref["name"],
                   landmark=text(b.get("landmark"),100), stepFree=choice(b.get("stepFree"),("Yes","No","Unknown")),
                   service=choice(b.get("service"),("Shelter","Blankets","Shelter and blankets")),
                   until=number(b.get("until"),now+60,now+12*3600,"closing time",True), **point)
    return {"ok":True}


def confirm(s,b,user,now):
    if b.get("action") in ("close","dismiss"):
        entry=record(s.get("entrances",{}),b.get("site"),"Entrance")
        check(entry["id"]==b.get("id") and entry.get("disputed"),409,"Dispute changed.")
        check(b.get("confirmed") is True,400,"Confirm with the operator.")
        del entry["disputed"]
        if b["action"]=="close":
            entry["closed"]=now
        else:
            entry["reviewed"]=now
        return {"ok":True}
    rows=s.get("suggestions",{})
    key=b.get("site")
    row=record(rows,key,"Suggestion")
    check(row["id"]==b.get("id"),409,"Suggestion changed.")
    if b.get("action")=="reject":
        del rows[key]
        return {"ok":True}
    check(b.get("action")=="verify" and b.get("confirmed") is True,400,"Operator confirmation required.")
    check(row["by"]!=user and row.get("first")!=user,403,"A different reviewer is required.")
    check(row["until"]>now,409,"Expired shift. Reject and request a fresh check.")
    current=s.setdefault("entrances",{}).get(key)
    if current and (current.get("closed") or distance(row,current)>.025) and not row.get("first"):
        row["first"]=user
        return {"second":True}
    s["entrances"][key]={k:v for k,v in row.items() if k not in ("by","first")}
    s["entrances"][key]["verified"]=now
    del rows[key]
    return {"ok":True}


def closed(s,b,now):
    row=record(s.get("entrances",{}),b.get("site"),"Entrance")
    check(row["id"]==b.get("id"),409,"Shift changed.")
    check(not row.get("closed") and now<row["until"],409,"Shift closed.")
    check(now>=row.get("reviewed",-900)+900,429,"Recently checked by staff.")
    row.setdefault("disputed",now)
    return {"ok":True}


def published(s,now):
    return {"entrances":[r for r in s.get("entrances",{}).values() if not r.get("closed") and r["until"]>now]}


def board(s,role,user,now):
    rows=s.get("checkins",{})
    contacts=s.get("duty",{})
    if role=="COORDINATOR":
        return dict(applications=[{**row, **history(s,uid)} for uid,row in s.get("volunteers",{}).items()],
                    duty=contacts.get(user), checks=list(rows.values()),
                    suggestions=[{**{k:v for k,v in row.items() if k not in ("by","first")},
                                  "second":bool(row.get("first"))} for row in s.get("suggestions",{}).values()],
                    disputes=[r for r in s.get("entrances",{}).values() if r.get("disputed") and r["until"]>now])
    return dict(contacts=[c for c in contacts.values() if c["until"]>now],checkin=rows.get(user),
                warning=bool(fog_warning(s,now)),**profile(s,user))
