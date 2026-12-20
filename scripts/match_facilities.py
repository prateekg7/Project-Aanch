"""Generate an offline review queue from one national Overpass snapshot."""
import argparse
import json
from collections import defaultdict
from pathlib import Path

from backend.areas import registry
from scripts.shelter_merge import normal, metres

ROOT = Path(__file__).resolve().parents[1]
GENERIC = set("railway station near road street behind opposite main under market hospital city colony area govt government night shelter home homeless urban public school building stand tent basera rain park nagar junction centre center complex".split())


def words(value):
    return {w for w in normal(value).split() if len(w)>3} - GENERIC


def keys(name):
    compact = normal(name).replace(" ", "")
    return words(name) | ({"="+compact.replace("annexe","annex")} if len(compact)>6 else set())


def search(places, elements):
    cities = {normal(c['name']):c for c in registry().values()}
    index = defaultdict(set)
    for i, item in enumerate(elements):
        tags = item["tags"]
        if tags.get("access") in {"private","no"} or tags.get("disused")=="yes":
            continue
        for word in keys(tags.get("name:en") or tags.get("name","")):
            index[word].add(i)
    for p in places:
        if p["lat"] is not None:
            continue
        city = cities.get(normal(p["city"]))
        tokens = (keys(p["name"]) | words(p["address"])) - words(p["city"])
        matches = []
        for i in sorted(set().union(*(index[t] for t in tokens))):
            item = elements[i]
            tags = item["tags"]
            name = tags.get("name:en") or tags.get("name","")
            point = item.get("center",item)
            coords = dict(lat=point["lat"],lng=point["lon"])
            if city and metres(city,coords)>40000:
                continue
            if not city and normal(tags.get("addr:city",""))!=normal(p["city"]):
                continue
            matches.append(dict(osm=f"{item['type']}/{item['id']}",name=name,**coords))
        yield dict(id=p["id"],name=p["name"],city=p["city"],address=p["address"],matches=matches)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("snapshot", type=Path, nargs="?", default=ROOT/".local/facilities.json")
    args = parser.parse_args()
    snapshot = json.loads(args.snapshot.read_text())
    if snapshot.get("remark") or not snapshot["elements"]:
        raise ValueError("Incomplete Overpass extract")
    places = json.loads((ROOT/"frontend/src/shelters.json").read_text())["places"]
    rows = list(search(places,snapshot["elements"]))
    (ROOT/".local/facility-review.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2))
    print(len(rows),"screened,",sum(bool(r["matches"]) for r in rows),"with possible matches")


if __name__=="__main__":
    main()
