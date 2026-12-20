from hashlib import sha256
from math import floor

from .domain_common import check, number, record
from .scoring import distance, EXPOSURE
from .seed import add_zone


def bucket(lat,lng):
    # 33 geohash bits: 17 longitude and 16 latitude subdivisions.
    x=min(131071,floor((lng+180)*131072/360))
    y=min(65535,floor((lat+90)*65536/180))
    value=x>>16
    for bit in range(15,-1,-1):
        value=(value<<2)|(((y>>bit)&1)<<1)|((x>>bit)&1)
    return f"{value:09x}",(y+.5)*180/65536-90,(x+.5)*360/131072-180


def delivery_status(s, ticket):
    zone = s["zones"].get("cell-"+ticket["cell_id"])
    if not zone:
        return "REVIEW"
    if zone["covered_kits"] >= zone["needed_kits"]:
        return "DELIVERED"
    return "PARTIAL" if zone["covered_kits"] else "VERIFIED"


def act(s,path,b,user,now):
    if path in ("/citizen/pin", "/citizen/reports"):
        member = path == "/citizen/reports"
        live = s["meta"].get("live")
        if member:
            check(live,400,"Live operations only")
            if b.get("action") == "history":
                mine = sorted((p for p in s["pins"].values() if p.get("owner")==user),
                              key=lambda p:p["created_at"], reverse=True)
                return {"reports":[{"created":p["created_at"], "status":delivery_status(s,p),
                                    "exposure":s["cells"][p["cell_id"]]["exposure_type"]}
                                   for p in mine[:30]]}
            check(b.get("action")=="save",400,"Choose save or history.")
        elif live and b.get("action")=="status":
            return {"status":delivery_status(s, record(s["pins"], b.get("ticket"), "Report"))}
        request_id=b.get("request_id") if live and not member else None
        if request_id is not None:
            from uuid import UUID
            try:
                check(isinstance(request_id,str) and str(UUID(request_id))==request_id,400,"Invalid report reference.")
            except ValueError:
                check(False,400,"Invalid report reference.")
            receipt=s.get("queued",{}).get(request_id)
            if receipt:
                return {"ticket":receipt["ticket"]}
        lat=number(b.get("lat"),-90,90,"latitude")
        lng=number(b.get("lng"),-180,180,"longitude")
        count=number(b.get("est_people"),1,1000,"headcount",True)
        exposure=b.get("exposure_type","OPEN_AIR")
        check(isinstance(exposure,str) and exposure in EXPOSURE,400,"Invalid exposure")
        check(distance({"lat":lat,"lng":lng},s["meta"]["area"])<=100,400,"Pin is outside the operating area")
        cid,clat,clng=bucket(lat,lng)
        if live:
            # A new request after a completed delivery needs a fresh review.
            # Retain previous cell IDs so earlier receipts keep their meaning.
            original = cid
            cycle = 1
            while (zone := s["zones"].get("cell-"+cid)) and zone["covered_kits"] >= zone["needed_kits"]:
                cycle += 1
                cid = f"{original}-{cycle}"
        pin=sha256((cid+'|'+user).encode()).hexdigest()
        cell=s["cells"].setdefault(cid,dict(id=cid,lat=clat,lng=clng,status="WATCHLIST",count=0,
                                          exposure_type=exposure,est_people=count))
        if pin not in s["pins"]:
            s["pins"][pin]=dict(id=pin,cell_id=cid,created_at=now)
            if member:
                s["pins"][pin]["owner"]=user
            cell["count"]+=1
            if cell["status"]=="WATCHLIST":
                cell["est_people"]=max(cell["est_people"],count)
        if live:
            if request_id:
                s.setdefault("queued",{})[request_id]={"ticket":pin}
            return {"saved":True} if member else {"ticket":pin}
    else:
        cell=record(s["cells"],b.get("cell_id"),"Reported cell")
        # IP-based anonymous reports cannot establish independent identities.
        quorum = cell["count"] >= 2 and not s["meta"].get("live")
        if cell["status"]=="WATCHLIST" and (quorum or path=="/citizen/verify"):
            if s["meta"].get("live"):
                cell["est_people"]=number(b.get("est_people"),1,1000,"verified headcount",True)
                cell["verified_at"]=now
            cell["status"]="DISPATCH_READY"
            zid="cell-"+cell["id"]
            add_zone(s,dict(id=zid,name=f"Reported cluster {cell['id'][-5:].upper()}",lat=cell["lat"],
                         lng=cell["lng"],needed_kits=cell["est_people"],covered_kits=0,
                         exposure_type=cell["exposure_type"]),now,4)
    return {"cell":dict(cell)}
