"""Refresh the read-only OSM extract with one request, or rebuild from saved JSON."""
import json
import math
import re
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
TARGET = HERE.parent / "frontend/src/directory.json"
RAIN = re.compile(r"rain\s*baser|रैन\s*बसेर", re.I)
NIGHT = re.compile(r"night shelters?\b|shelter (home )?for (the )?(urban )?homeless|homeless shelter", re.I)
EXCLUDE = re.compile(r"\b(hotel|pump|borewell|restaurant|cafe|bus stop|bus shelter|dhaba|homestay|lodge|closed)\b", re.I)


def listing(row):
    tags = row.get("tags", {})
    name = (tags.get("name") or tags.get("name:en") or "").strip()
    if not name or tags.get("access") in {"private","no"} or tags.get("disused")=="yes":
        return
    if tags.get("office") == "ngo":
        kind = "ngo"
    elif (tags.get("tourism") in {"hotel","motel","guest_house"} or
          tags.get("shelter_type") in {"gazebo","weather_shelter","public_transport"} or
          tags.get("building") == "roof"):
        return
    elif EXCLUDE.search(name) or tags.get("amenity") in {"restaurant","cafe","drinking_water"}:
        return
    elif RAIN.search(name):
        kind = "rain"
    elif NIGHT.search(name):
        kind = "night"
    else:
        # Generic shelters include bus stops and private residences.
        return
    point = row.get("center", row)
    lat, lng = point["lat"], point["lon"]
    if not (6 <= lat <= 38 and 68 <= lng <= 98):
        return
    address = ", ".join(dict.fromkeys(tags["addr:"+k] for k in
                        ("street","suburb","city","district","state") if tags.get("addr:"+k)))
    return dict(id=f"{row['type']}/{row['id']}", name=name, kind=kind, lat=lat, lng=lng,
                address=address, hours=tags.get("opening_hours",""))


def extract(data):
    if data.get("remark"):
        raise ValueError(data["remark"])
    places = []
    for row in data["elements"]:
        p = listing(row)
        if p and not any(old["kind"]==p["kind"] and old["name"].casefold()==p["name"].casefold()
                         and math.hypot(old["lat"]-p["lat"],old["lng"]-p["lng"])<.00025 for old in places):
            places.append(p)
    if {p["kind"] for p in places} != {"ngo","rain","night"}:
        raise ValueError("Incomplete directory. Keeping prior snapshot.")
    return dict(source="© OpenStreetMap contributors", license="https://www.openstreetmap.org/copyright",
                timestamp=data["osm3s"]["timestamp_osm_base"], places=places)


if __name__ == "__main__":
    if len(sys.argv)>1:
        raw=json.loads(Path(sys.argv[1]).read_text())
    else:
        query=(HERE/"directory.overpass").read_text()
        req=Request("https://overpass-api.de/api/interpreter",data=urlencode({"data":query}).encode(),
                    headers={"User-Agent":"SheetLaharSanta/1.0 (India relief directory; single offline extract)"})
        with urlopen(req,timeout=180) as response:
            raw=json.load(response)
    data=extract(raw)
    print(data["timestamp"], Counter(p["kind"] for p in data["places"]))
    temp=TARGET.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    temp.replace(TARGET)
